/**
 * Installing the built-in voice: the Kokoro model as ONNX and the voices
 * file that goes with it, downloaded into the data folder — where
 * `kokoroFiles.js` looks for them — checked by size and SHA-256 and, when
 * the Python side is there, loaded once. Nothing here runs unless a person
 * runs `npm run install-speech`.
 * @module api/speech/install
 */

import { createWriteStream, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileDigest } from '../cutout/probeBuiltin.js';
import { MODELS_FOLDER, MODEL_FILE, VOICES_FILE } from './engines/kokoroFiles.js';

/** The files kokoro-onnx publishes with its releases: the model with phoneme durations. */
const RELEASE = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.1';
/** @typedef {{ file: string, url: string, bytes: number, digest: string, what: string }} Download */
/** @type {Readonly<Record<'model'|'voices', Download>>} `digest`: the start of the SHA-256 */
export const FILES = Object.freeze({
  model: {
    ...{ file: MODEL_FILE, url: `${RELEASE}/kokoro-v1.0.onnx`, bytes: 325_505_369 },
    ...{ digest: 'beb0d1848dee', what: 'the Kokoro model (82 million parameters, Apache 2.0)' },
  },
  voices: {
    ...{ file: VOICES_FILE, url: `${RELEASE}/voices-v1.0.bin`, bytes: 28_214_398 },
    ...{ digest: 'bca610b8308e', what: 'its voices' },
  },
});

/** @param {string} file @returns {number} Its size; -1 when it is not there */
function sizeOf(file) {
  try {
    return statSync(file).size;
  } catch {
    return -1; // not there yet
  }
}

/**
 * Download one file beside where it belongs, and make sure it is the file.
 * @param {Download} item - `bytes` 0 and `digest` '' trust the server (a mirror)
 * @param {string} partial - Where to write it
 * @param {(line: string) => void} log
 * @throws {Error} When the server does not answer with the file
 */
async function download(item, partial, log) {
  const { url, bytes, digest, what } = item;
  log(`Downloading ${what}${bytes ? `, ${Math.round(bytes / 1e6)} MB` : ''}`);
  log(`  from ${url}`);
  // A minute to begin answering; the download itself may take as long as it takes.
  const waiting = new AbortController();
  const patience = setTimeout(() => waiting.abort(), 60_000);
  const answer = await fetch(url, { signal: waiting.signal })
    .catch((err) => {
      const cause = waiting.signal.aborted ? 'no answer' : err.cause?.code || err.cause?.message;
      throw new Error(`Cannot download ${what} (${url}): ${cause || err.message}`);
    })
    .finally(() => clearTimeout(patience));
  if (!answer.ok) throw new Error(`Cannot download ${what} (${url}): HTTP ${answer.status}`);
  const want = bytes || Number(answer.headers.get('content-length')) || 0;
  let [got, said] = [0, 0];
  const count = new Transform({
    transform(chunk, _encoding, done) {
      got += chunk.length;
      const tenth = want ? Math.floor((got / want) * 10) : 0;
      if (tenth > said && tenth < 10) log(`  ${tenth * 10}%`);
      said = Math.max(said, tenth);
      done(null, chunk);
    },
  });
  const body = Readable.fromWeb(/** @type {any} */ (answer.body));
  await pipeline(body, count, createWriteStream(partial)).catch((err) => {
    throw new Error(`The download stopped (${url}): ${err.cause?.code || err.message}`);
  });
  if (got <= 0 || (want && got !== want))
    throw new Error(`The download is ${got} bytes, not ${want}: it is not ${what}. Try again.`);
  if (digest && (await fileDigest(partial)) !== digest)
    throw new Error(`The download of ${what} is damaged (its SHA-256 is another): try again.`);
}

/**
 * Install the model and its voices.
 * @param {Object} options
 * @param {string} options.dataDir - `NEAREDIT_DATA_DIR`
 * @param {(line: string) => void} options.log
 * @param {(model: string, voices: string) => Promise<{ reason: string, broken?: boolean }>} options.check -
 *   Loads the files with the Python the worker will run in: `reason` '' when
 *   they load and speak, `broken` when they are there and are not that
 * @param {{ model?: string, voices?: string }} [options.urls] - Other addresses (a mirror)
 * @param {boolean} [options.force] - Download again although the files are there
 * @param {Record<'model'|'voices', Download>} [options.files] - For tests: what to fetch
 * @returns {Promise<{ model: string, voices: string, downloaded: string[], ready: boolean,
 *   reason: string }>} `ready` is false, with the `reason`, when the files are
 *   in place but the Python side cannot run them yet
 * @throws {Error} Saying what failed; nothing is left half-written
 */
export async function installSpeech(options) {
  const { dataDir, log, check, urls = {}, force = false, files = FILES } = options;
  const folder = join(dataDir, MODELS_FOLDER);
  const paths = { model: join(folder, files.model.file), voices: join(folder, files.voices.file) };
  /** @type {Record<string, string>} Where each file is read from for the check */
  const at = { ...paths };
  const partials = [];
  try {
    for (const name of /** @type {const} */ (['model', 'voices'])) {
      const mirror = urls[name];
      const item = mirror ? { ...files[name], url: mirror, bytes: 0, digest: '' } : files[name];
      const has = sizeOf(paths[name]);
      if (!force && (item.bytes ? has === item.bytes : has > 0)) {
        log(`Already installed: ${paths[name]}`);
        continue;
      }
      if (has >= 0 && !force) log(`${paths[name]} is ${has} bytes, not ${item.bytes}: again`);
      mkdirSync(folder, { recursive: true });
      at[name] = `${paths[name]}.${process.pid}.part`;
      partials.push(at[name]);
      await download(item, at[name], log);
    }
    const { reason, broken } = await check(at.model, at.voices);
    if (broken) throw new Error(`What was downloaded does not load: ${reason}`);
    const downloaded = [];
    for (const name of /** @type {const} */ (['model', 'voices'])) {
      if (at[name] === paths[name]) continue;
      renameSync(at[name], paths[name]);
      log(`Saved ${sizeOf(paths[name])} bytes to ${paths[name]}`);
      downloaded.push(paths[name]);
    }
    log(reason ? `Not ready yet: ${reason}` : 'Ready: the model loads and speaks.');
    return { ...paths, downloaded, ready: !reason, reason };
  } finally {
    for (const partial of partials) rmSync(partial, { force: true });
  }
}
