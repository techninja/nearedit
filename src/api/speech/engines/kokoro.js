/**
 * The built-in engine: `workers/speech.py` runs the Kokoro model (82
 * million parameters, Apache 2.0) with the kokoro-onnx library on the
 * processor, and says when every word is heard. Whether it works is found
 * by really asking — the worker is started with `--check`: the interpreter
 * runs, the imports work, the model loads and says a word — and the answer
 * is remembered until what it was asked of changes. Nothing is downloaded
 * here: `npm run install-speech` fetches the model.
 * Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/kokoro
 */

import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileDigest } from '../../cutout/probeBuiltin.js';
import { run } from '../../lib/ffmpeg.js';
import { HttpError } from '../../lib/httpErrors.js';
import { WORKER_SCRIPT, WORKER_VERSION, kokoroFailure, kokoroFiles } from './kokoroFiles.js';
import { kokoroVoices } from './kokoroVoices.js';
import { unavailable } from './types.js';

/** @typedef {import('./types.js').Engine} Engine */
/** @typedef {import('./types.js').EngineState} EngineState */
/** @typedef {import('./kokoroFiles.js').KokoroFiles} KokoroFiles */

/** Seconds the check may take: a cold disk and a busy machine load slowly. */
const CHECK_SECONDS = 120;
/** What the credit says of the model and its licence. */
export const KOKORO = Object.freeze({ model: 'Kokoro', license: 'Apache 2.0' });

/** @type {Map<string, Promise<EngineState & { broken?: boolean }>>} */
const probes = new Map();

/** @param {string} file @returns {string} What changes when the file does; '' when it is not there */
function stamp(file) {
  try {
    const { size, mtimeMs } = statSync(file);
    return `${size}:${mtimeMs}`;
  } catch {
    return ''; // missing: the check itself says so
  }
}

/**
 * Start the worker once with its model, and say what it is.
 * @param {KokoroFiles} files
 * @returns {Promise<EngineState & { broken?: boolean }>} `broken`: the files
 *   are there and do not load (as opposed to a Python that lacks something)
 */
export async function probeKokoro(files) {
  for (const code of [existsSync(files.model) ? 0 : 4, existsSync(files.voices) ? 0 : 4]) {
    const missing = existsSync(files.model) ? 'no voices file' : 'no model';
    if (code) return unavailable(kokoroFailure({ code, stderr: missing }, files).reason);
  }
  try {
    const args = [WORKER_SCRIPT, '--model', files.model, '--voices', files.voices, '--check'];
    const { stdout } = await run(files.python, args, { timeout: CHECK_SECONDS * 1000 });
    const facts = JSON.parse(stdout.trim().split('\n').pop() || '{}');
    const revision = `kokoro-${await fileDigest(files.model)}/${facts.kokoro_onnx}/w${WORKER_VERSION}`;
    const detail =
      `Python ${facts.python} at ${files.python}, kokoro-onnx ${facts.kokoro_onnx}, ` +
      `onnxruntime ${facts.onnxruntime}; model ${files.model}`;
    return {
      ...{ available: true, reason: '', detail, ...KOKORO, revision },
      ...{ voices: kokoroVoices(facts.voices), timings: facts.timings === true },
    };
  } catch (err) {
    const { reason, broken } = kokoroFailure(err, files, CHECK_SECONDS);
    return { ...unavailable(reason), broken };
  }
}

/** @type {Engine} */
export const kokoro = {
  id: 'kokoro',
  name: 'Kokoro (built in)',
  setting: 'SPEECH_PYTHON',
  async state({ fresh = false } = {}) {
    const files = kokoroFiles();
    const { python, model, voices } = files;
    const key = [python, model, stamp(model), voices, stamp(voices), stamp(WORKER_SCRIPT)].join(
      '|',
    );
    if (fresh || !probes.has(key)) probes.set(key, probeKokoro(files));
    const found = await /** @type {Promise<EngineState>} */ (probes.get(key));
    // A failure may pass (a model being installed, a busy machine): the next question asks again.
    if (!found.available) probes.delete(key);
    return found;
  },
  async speak({ text, voice, speed }, { dir, signal, onProgress }) {
    const files = kokoroFiles();
    const [script, out] = [join(dir, 'text.txt'), join(dir, 'said.wav')];
    writeFileSync(script, text);
    const args = [WORKER_SCRIPT, '--model', files.model, '--voices', files.voices];
    args.push('--voice', voice, '--speed', String(speed), '--text', script, '--out', out);
    if (files.threads) args.push('--threads', String(files.threads));
    /** @type {Record<string, any>} */
    let done = {};
    let pending = '';
    const onStdout = (/** @type {Buffer} */ chunk) => {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop() || '';
      for (const line of lines.filter((one) => one.trim().startsWith('{'))) {
        const said = JSON.parse(line);
        if (said.done) done = said;
        else if (Number.isFinite(said.progress)) onProgress?.(said.progress, said.message);
      }
    };
    onProgress?.(0.01, 'Loading the voice model');
    try {
      await run(files.python, args, { signal, onStdout });
    } catch (err) {
      if (err.killedBy === 'aborted') throw err;
      const { status, reason } = kokoroFailure(err, files);
      throw new HttpError(status, reason);
    }
    if (!done.done || !existsSync(out))
      throw new HttpError(502, 'The speech worker ended without a sound file');
    const words = Array.isArray(done.words) && done.words.length ? done.words : null;
    return { file: out, words, language: done.language, model: `${KOKORO.model} — ${voice}` };
  },
};
