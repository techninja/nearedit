/**
 * A speech program of the user's own: `SPEECH_COMMAND`, any program that
 * speaks this protocol (version 1) — the one `GENERATE_COMMAND` speaks,
 * for sound.
 *
 * The program is started once for each request, without a shell, and gets
 * one JSON object on its standard input.
 *
 * - **Asked what it is** — `{ "nearedit": 1, "probe": true }` — it prints
 *   one line `{ "kinds": ["speech"], "model": "…", "license": "…",
 *   "voices": ["id", … or { "id", "name", "language" }, …] }` and exits
 *   with 0, within 20 seconds.
 * - **Asked to speak** — `{ "nearedit": 1, "kind": "speech", "text",
 *   "voice", "speed", "output" }` — it writes one sound file, `output` plus
 *   the extension of what it made (`.wav`, `.mp3`, `.flac`, `.ogg`, `.m4a`),
 *   and exits with 0.
 * - While it works it may print lines `{ "progress": 0…1, "message": "…" }`;
 *   any other line is shown as a message. A last line may name `"model"`,
 *   `"license"`, a `"note"`, and `"words"`: `[{ "word", "start", "end" }]`,
 *   the typed words with the seconds each is heard at, when it knows them.
 * - It fails by exiting with another code; the last lines of its standard
 *   error are the reason. Cancelled, it gets SIGTERM, and SIGKILL three
 *   seconds later.
 *
 * Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/command
 */

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { commandRevision } from '../../generate/backends/command.js';
import { jsonLine, runCommand } from '../../generate/backends/commandProcess.js';
import { EXTENSIONS, extOf } from '../../generate/files.js';
import { HttpError } from '../../lib/httpErrors.js';
import { getSpeechSettings } from '../settings.js';
import { toWav } from '../sound.js';
import { listedVoices } from './openai.js';
import { unavailable } from './types.js';

/** @typedef {import('./types.js').Engine} Engine */
/** @typedef {import('./types.js').EngineState} EngineState */

export const PROTOCOL = 1;
const NAME = 'SPEECH_COMMAND';
const PROBE_MS = 20_000;
const UNSET = 'Set SPEECH_COMMAND to a program that speaks (see SPEECH.md § Engines)';

/** @type {Map<string, Promise<EngineState>>} What each command line answered */
const probes = new Map();
/** @type {(value: unknown, max: number) => string} */
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/**
 * Ask the program what it is.
 * @param {string} line - `SPEECH_COMMAND`
 * @param {number} [timeout] - For tests
 * @returns {Promise<EngineState>}
 */
export async function probeSpeechCommand(line, timeout = PROBE_MS) {
  try {
    const asked = { nearedit: PROTOCOL, probe: true };
    const { lines } = await runCommand(line, asked, { timeout, name: NAME });
    const answer = lines.map(jsonLine).find((one) => Array.isArray(one?.kinds));
    if (!answer?.kinds.includes('speech'))
      return unavailable(
        'SPEECH_COMMAND does not speak the protocol: asked what it is, it did not name the ' +
          `kind "speech". It printed: ${lines.slice(-1)[0] || 'nothing'}`,
        line,
      );
    return {
      ...{ available: true, reason: '', detail: line },
      ...{ model: text(answer.model, 200) || 'Your own speech program' },
      ...{ license: text(answer.license, 80), revision: `command:${commandRevision(line)}` },
      ...{ voices: listedVoices(answer.voices), timings: answer.timings === true },
    };
  } catch (err) {
    return unavailable(err.message, line);
  }
}

/** @type {Engine} */
export const command = {
  id: 'command',
  name: 'A speech program of your own',
  setting: NAME,
  async state({ fresh = false } = {}) {
    const line = getSpeechSettings().command.trim();
    if (!line) return unavailable(UNSET);
    if (fresh || !probes.has(line)) probes.set(line, probeSpeechCommand(line));
    const found = await /** @type {Promise<EngineState>} */ (probes.get(line));
    // A failure may pass (a program being installed): the next question asks again.
    if (!found.available) probes.delete(line);
    return found;
  },
  async speak({ text: script, voice, speed }, { dir, signal, onProgress }) {
    const line = getSpeechSettings().command.trim();
    if (!line) throw new HttpError(503, UNSET);
    const output = join(dir, 'result');
    const asked = { nearedit: PROTOCOL, kind: 'speech', text: script, voice, speed, output };
    /** @type {Record<string, any>} */
    let last = {};
    const onLine = (/** @type {string} */ printed) => {
      const said = jsonLine(printed);
      if (!said) return onProgress?.(NaN, printed.slice(0, 200));
      last = { ...last, ...said };
      const message = text(said.message, 200) || undefined;
      if (Number.isFinite(said.progress) || message)
        onProgress?.(Math.min(0.99, Math.max(0, said.progress)), message);
    };
    await runCommand(line, asked, { signal, onLine, name: NAME });
    const made = readdirSync(dir).filter(
      (name) => name.startsWith('result.') && EXTENSIONS.audio.includes(extOf(name)),
    );
    if (made.length !== 1)
      throw new HttpError(
        502,
        `SPEECH_COMMAND exited without ${made.length ? 'exactly one' : 'a'} sound file at "output" plus an extension`,
      );
    const file = await toWav(join(dir, made[0]), join(dir, 'said.wav'), { signal, what: NAME });
    return {
      ...{ file, words: Array.isArray(last.words) ? last.words : null },
      ...{
        model: text(last.model, 200) || undefined,
        license: text(last.license, 80) || undefined,
      },
      note: text(last.note, 300) || undefined,
    };
  },
};
