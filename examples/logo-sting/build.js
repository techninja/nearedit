#!/usr/bin/env node
/**
 * Write the logo sting's documents — the opening and the logo wipe, each
 * for a wide and for a tall frame — and the audio logo alone, as
 * `logo-sting.wav`:
 *
 *   node examples/logo-sting/build.js
 *
 * Then look at a frame, or render:
 *
 *   node bin/nearedit.js frame  examples/logo-sting/opening.json --time 1.1
 *   node bin/nearedit.js render examples/logo-sting/opening.json -o opening.mp4
 *   node bin/nearedit.js render examples/logo-sting/wipe.json -o wipe.mp4
 *
 * To hear the other candidates for the audio logo, each as a file:
 *
 *   node examples/logo-sting/build.js --candidates some/folder
 * @module examples/logo-sting/build
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { normalizeEdl, validateEdl } from '#utils/edl/index.js';
import { encodeWav, renderSong } from '#utils/music/index.js';
import { buildOpening } from './opening.js';
import { printDocument } from './print.js';
import { CHOSEN, MNEMONICS, logoSong } from './sound.js';
import { buildWipe } from './wipe.js';

const WIDE = { width: 1920, height: 1080 };
const TALL = { width: 1080, height: 1920 };

/**
 * Every document of the example, by file name.
 * @returns {Record<string, Record<string, any>>}
 */
export function documents() {
  return {
    'opening.json': buildOpening(WIDE),
    'opening-tall.json': buildOpening(TALL),
    'wipe.json': buildWipe(WIDE),
    'wipe-tall.json': buildWipe(TALL),
  };
}

/**
 * The audio logo as the bytes of a WAV file: the engine's own rendering of
 * its song, 48 kHz, 16 bits, stereo.
 * @param {string} [which] - A key of `MNEMONICS`
 * @returns {Uint8Array}
 */
export function logoWav(which = CHOSEN) {
  return encodeWav([renderSong(logoSong(which))], 48000);
}

/**
 * Write every candidate for the audio logo into a folder.
 * @param {string} folder
 */
function writeCandidates(folder) {
  mkdirSync(folder, { recursive: true });
  for (const [id, { name, about }] of Object.entries(MNEMONICS)) {
    const out = join(folder, `logo-sting-${id}.wav`);
    writeFileSync(out, logoWav(id));
    const chosen = id === CHOSEN ? ' (the one in the example)' : '';
    process.stdout.write(`${out}: “${name}”${chosen} — ${about}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv.indexOf('--candidates');
  if (flag > 0) {
    if (!process.argv[flag + 1]) throw new Error('--candidates needs a folder to write into');
    writeCandidates(process.argv[flag + 1]);
    process.exit(0);
  }
  const wav = fileURLToPath(new URL('./logo-sting.wav', import.meta.url));
  writeFileSync(wav, logoWav());
  process.stdout.write(`${wav}: the audio logo, “${MNEMONICS[CHOSEN].name}”\n`);
  for (const [name, doc] of Object.entries(documents())) {
    const check = validateEdl(normalizeEdl(doc));
    if (!check.valid) {
      throw new Error(`${name} is not valid: ${JSON.stringify(check.problems.slice(0, 5))}`);
    }
    const out = fileURLToPath(new URL(`./${name}`, import.meta.url));
    writeFileSync(out, printDocument(doc));
    const clips = doc.tracks.reduce((n, track) => n + track.clips.length, 0);
    process.stdout.write(`${out}: ${clips} clips on ${doc.tracks.length} tracks\n`);
  }
}
