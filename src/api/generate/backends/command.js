/**
 * A generator of the user's own: `GENERATE_COMMAND`, any program that
 * speaks this protocol (version 1).
 *
 * The program is started once for each request, without a shell, and gets
 * one JSON object on its standard input.
 *
 * - **Asked what it is** — `{ "nearedit": 1, "probe": true }` — it prints
 *   one line `{ "kinds": ["image", "video"], "model": "…", "license": "…" }`
 *   and exits with 0, within 20 seconds.
 * - **Asked to generate** — `{ "nearedit": 1, "kind", "prompt", "negative",
 *   "seed", "width", "height", "frames", "fps", "seconds", "start",
 *   "settings", "output" }` — it writes one file, `output` plus the
 *   extension of what it made (`.png`, `.jpg`, `.webp`; `.mp4`, `.webm`,
 *   `.mov`), and exits with 0. `start` is the path of a picture to begin
 *   from, or `""`; `frames`, `fps` and `seconds` are 0 for a picture.
 * - While it works it may print lines `{ "progress": 0…1, "message": "…" }`;
 *   any other line is shown as a message. A last line may name `"model"`,
 *   `"license"` and a `"note"`.
 * - It fails by exiting with another code; the last lines of its standard
 *   error are the reason. Cancelled, it gets SIGTERM, and SIGKILL three
 *   seconds later.
 *
 * Contract: docs/app-spec/GENERATE.md § Generators; GENERATE-SETUP.md has
 * an example program.
 * @module api/generate/backends/command
 */

import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getConfig } from '../../lib/config.js';
import { HttpError } from '../../lib/httpErrors.js';
import { EXTENSIONS, extOf } from '../files.js';
import { jsonLine, runCommand } from './commandProcess.js';

/** @typedef {import('./types.js').Backend} Backend */
/** @typedef {import('./types.js').Availability} Availability */

export const PROTOCOL = 1;
const PROBE_MS = 20_000;
const UNSET = 'Set GENERATE_COMMAND to a program that generates (see GENERATE-SETUP.md)';
const KINDS = ['image', 'video'];

/** @type {Map<string, Promise<Availability>>} What each command line answered */
const probes = new Map();

/**
 * @param {string} command
 * @returns {string} What a key knows the program by: a digest of its command line
 */
export const commandRevision = (command) =>
  createHash('sha256').update(command).digest('hex').slice(0, 12);

/**
 * Ask the program what it is.
 * @param {string} command
 * @param {number} [timeout] - For tests
 * @returns {Promise<Availability>}
 */
export async function probeCommand(command, timeout = PROBE_MS) {
  const fail = (/** @type {string} */ reason) =>
    /** @type {Availability} */ ({ available: false, reason, detail: command, makes: [] });
  try {
    const { lines } = await runCommand(command, { nearedit: PROTOCOL, probe: true }, { timeout });
    const answer = lines.map(jsonLine).find((line) => Array.isArray(line?.kinds));
    const makes = (answer?.kinds || []).filter((/** @type {any} */ kind) => KINDS.includes(kind));
    if (!makes.length)
      return fail(
        'GENERATE_COMMAND does not speak the protocol: asked what it is, it named no kind ' +
          `("image", "video"). It printed: ${lines.slice(-1)[0] || 'nothing'}`,
      );
    const text = (/** @type {unknown} */ value) => (typeof value === 'string' ? value.trim() : '');
    const [model, license] = [text(answer.model).slice(0, 200), text(answer.license).slice(0, 80)];
    return { available: true, reason: '', detail: command, makes, model, license };
  } catch (err) {
    return fail(err.message);
  }
}

/** @type {Backend} */
export const command = {
  id: 'command',
  name: 'A program of your own',
  setting: 'GENERATE_COMMAND',
  async available({ fresh = false } = {}) {
    const line = getConfig().generate.command.trim();
    if (!line) return { available: false, reason: UNSET, detail: '', makes: [] };
    if (fresh || !probes.has(line)) probes.set(line, probeCommand(line));
    const found = await /** @type {Promise<Availability>} */ (probes.get(line));
    // A failure may pass (a program being installed): the next question asks again.
    if (!found.available) probes.delete(line);
    return found;
  },
  async run(request, { dir, signal, onProgress, loaded }) {
    const line = getConfig().generate.command.trim();
    if (!line) throw new HttpError(503, UNSET);
    const { kind, prompt, negative, seed, width, height, frames, fps, seconds, start } = request;
    const output = join(dir, 'result');
    const asked = {
      ...{ nearedit: PROTOCOL, kind, prompt, negative, seed, width, height, frames, fps },
      ...{ seconds, start, settings: request.knobs, output },
    };
    /** @type {Record<string, any>} */
    let last = {};
    const onLine = (/** @type {string} */ text) => {
      const said = jsonLine(text);
      if (!said) return onProgress(NaN, text.slice(0, 200));
      last = { ...last, ...said };
      const message = typeof said.message === 'string' ? said.message.slice(0, 200) : undefined;
      if (Number.isFinite(said.progress) || message)
        onProgress(Math.min(0.99, Math.max(0, said.progress)), message);
    };
    await runCommand(line, asked, { signal, onLine });
    const allowed = [...EXTENSIONS.image, ...EXTENSIONS.video];
    const made = readdirSync(dir).filter(
      (name) => name.startsWith('result.') && allowed.includes(extOf(name)),
    );
    if (made.length !== 1)
      throw new HttpError(
        502,
        `GENERATE_COMMAND exited without ${made.length ? 'exactly one' : 'a'} file at "output" plus an extension`,
      );
    const text = (/** @type {unknown} */ value, /** @type {string} */ fallback) =>
      typeof value === 'string' && value.trim() ? value.trim() : fallback;
    return {
      file: join(dir, made[0]),
      ...{
        model: text(last.model, loaded.preset.model),
        license: text(last.license, loaded.preset.license),
      },
      note: text(last.note, '').slice(0, 300),
    };
  },
};
