/**
 * The voice the operating system has, when there is one: plain, but
 * nothing to install. Which program speaks depends on the machine —
 * `say` on macOS, Windows speech on Windows, `espeak-ng` wherever it is
 * installed — and none of them says when a word is heard: the words are
 * timed afterwards (`words.js`). Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/system
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { run as realRun } from '../../lib/ffmpeg.js';
import { HttpError } from '../../lib/httpErrors.js';
import { toWav } from '../sound.js';
import { espeak, say, windows } from './systemPrograms.js';
import { unavailable } from './types.js';

/** @typedef {import('./types.js').Engine} Engine */
/** @typedef {import('./systemPrograms.js').SystemProgram} SystemProgram */

/** How long what was found on this machine is believed, milliseconds. */
const BELIEVED_MS = 60_000;
const NONE =
  'This machine has no voice of its own: none of say (macOS), Windows speech, espeak-ng was found';

/**
 * @param {string} platform - `process.platform`
 * @returns {SystemProgram[]} The programs to look for, the system's own first
 */
export function programsFor(platform) {
  if (platform === 'darwin') return [say, espeak];
  return platform === 'win32' ? [windows, espeak] : [espeak];
}

/**
 * @param {Object} [io] - Injectable, for tests
 * @param {typeof realRun} [io.run]
 * @param {string} [io.platform]
 * @returns {Engine}
 */
export function createSystemSpeech({ run = realRun, platform = process.platform } = {}) {
  /** @type {{ at: number, found: Promise<{ program: SystemProgram, detail: string,
   *   voices: import('./types.js').Voice[] } | null> } | null} */
  let known = null;
  const look = async () => {
    for (const program of programsFor(platform)) {
      try {
        return { program, ...(await program.find(run)) };
      } catch {
        // not on this machine (or it does not start): the next one
      }
    }
    return null;
  };
  const find = (fresh = false) => {
    if (fresh || !known || Date.now() - known.at > BELIEVED_MS)
      known = { at: Date.now(), found: look() };
    return known.found;
  };
  return {
    id: 'system',
    name: 'The voice of this computer',
    setting: '',
    async state({ fresh = false } = {}) {
      const found = await find(fresh);
      if (!found) {
        known = null; // a program may be installed meanwhile: the next question looks again
        return unavailable(NONE);
      }
      const { program, detail, voices } = found;
      return {
        ...{ available: true, reason: '', detail, model: program.name, license: '' },
        ...{ revision: `${program.id}/${detail.replace(/\s+/g, '_').slice(0, 40)}` },
        ...{ voices, timings: false },
      };
    },
    async speak({ text, voice, speed }, { dir, signal, onProgress }) {
      const found = await find();
      if (!found) throw new HttpError(503, NONE);
      const script = join(dir, 'text.txt');
      writeFileSync(script, text);
      onProgress?.(0.1, `Speaking with ${found.program.name}`);
      let made;
      try {
        made = await found.program.speak({ voice, speed, text: script, dir }, run, signal);
      } catch (err) {
        if (err.killedBy === 'aborted') throw err;
        const said = String(err.stderr || err.message)
          .trim()
          .split('\n')
          .pop();
        throw new HttpError(502, `${found.program.name} failed: ${said}`);
      }
      const file = await toWav(made, join(dir, 'said.wav'), { signal, what: found.program.name });
      return { file, words: null, model: `${found.program.name} — ${voice || 'default voice'}` };
    },
  };
}

/** The engine on this machine. */
export const system = createSystemSpeech();
