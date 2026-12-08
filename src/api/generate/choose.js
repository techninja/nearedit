/**
 * Which preset, on which generator, makes what a clip asks for. A clip
 * that names a preset gets that one, or a plain reason why not; a clip
 * that names none — the casual level — gets the first that is usable for
 * its kind, and is told which. Ollama and a program of the user's own have
 * no workflow file: each is offered as a preset of its own name.
 * Contract: docs/app-spec/GENERATE.md § Two levels, one interface.
 * @module api/generate/choose
 */

import { KINDS } from '#utils/generate/index.js';
import { HttpError } from '../lib/httpErrors.js';
import { availability } from './availability.js';
import { BACKENDS } from './backends/index.js';
import { builtins } from './builtin.js';
import { listPresets } from './presets.js';

export { availability };

/** @typedef {import('./presets.js').Loaded} Loaded */
/** @typedef {import('./backends/types.js').Availability} Availability */
/**
 * @typedef {Object} Candidate - A preset, the generator it runs on, and whether that is there
 * @property {Loaded} loaded
 * @property {import('./backends/types.js').Backend} backend
 * @property {Availability} state
 */

/**
 * Every preset there is, with the generator it runs on and whether that is there.
 * @param {{ fresh?: boolean }} [options]
 * @returns {Promise<Candidate[]>} The data folder's first, then the shipped
 *   ones, then Ollama, then the user's program
 */
export async function candidates({ fresh = false } = {}) {
  const files = await Promise.all(
    listPresets().map(async (loaded) => {
      const backend = BACKENDS[loaded.preset.backend];
      return { loaded, backend, state: await availability(backend.id, fresh) };
    }),
  );
  const own = await builtins(fresh);
  const taken = new Set(files.map((one) => one.loaded.preset.id));
  return [...files, ...own.filter((one) => !taken.has(one.loaded.preset.id))];
}

/**
 * Of the presets that can be used, the one for a description that names
 * none: one that begins as the description does — from a start picture,
 * or from words alone — when there is one, else the first. (A preset
 * that animates a picture, asked for a clip from words, is refused by its
 * generator for the picture it was not given.)
 * @param {Candidate[]} ready - Usable presets of the right kind, in order
 * @param {boolean} fromPicture - The description has a start picture
 * @returns {Candidate | undefined}
 */
export function fittest(ready, fromPicture) {
  const begins = (/** @type {Candidate} */ one) => 'start' in (one.loaded.preset.inputs || {});
  return ready.find((one) => begins(one) === fromPicture) || ready[0];
}

/**
 * The preset and generator for a description.
 * @param {Record<string, any>} description - `describe(generate)`
 * @returns {Promise<Candidate>}
 * @throws {HttpError} 422 for a preset that does not exist, cannot be used
 *   or makes something else; 503 when no generator that could make it is there
 */
export async function chooseGenerator(description) {
  const all = await candidates();
  const what = KINDS[description.kind].label;
  if (description.preset) {
    const found = all.find((one) => one.loaded.preset.id === description.preset);
    if (!found) throw new HttpError(422, `There is no preset called “${description.preset}”`);
    const { preset, problems } = found.loaded;
    if (problems.length) {
      const { path, message } = problems[0];
      throw new HttpError(422, `The preset “${preset.id}” cannot be used: ${path} ${message}`);
    }
    if (preset.kind !== description.kind)
      throw new HttpError(
        422,
        `“${preset.name}” makes a ${KINDS[preset.kind].label}, not a ${what}`,
      );
    if (!found.state.available) throw new HttpError(503, found.state.reason);
    return found;
  }
  const fitting = all.filter((one) => one.loaded.preset.kind === description.kind);
  const ready = fitting.filter((one) => !one.loaded.problems.length && one.state.available);
  const usable = fittest(ready, Boolean(description.start));
  if (usable) return usable;
  const reasons = [...new Set(fitting.map((one) => one.state.reason).filter(Boolean))];
  const hint = reasons.length
    ? reasons.join('; ')
    : `No preset makes a ${what} — see GENERATE-SETUP.md`;
  throw new HttpError(503, `Nothing is connected that can make a ${what}. ${hint}`);
}
