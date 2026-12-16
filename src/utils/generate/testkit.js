/**
 * Test helpers for generated clips: results as a finished job gives them,
 * with keys that really are the keys of what they were made from. Not part
 * of the runtime API — import it from tests.
 * @module utils/generate/testkit
 */

import { describe } from './block.js';
import { basisText, generateKey } from './key.js';

/** A basis as a ComfyUI preset at 1280 × 720 gives it. */
export const REAL = Object.freeze({ backend: 'comfyui', revision: 'r1', width: 1280, height: 720 });
/** The basis of a stand-in card. */
export const CARD = Object.freeze({
  backend: 'standin',
  revision: 'card-1',
  width: 1280,
  height: 720,
});

/**
 * The result of a `generate` job for a description.
 * @param {any} generate - A block or a description
 * @param {Record<string, any>} [over] - Fields of the result; `basis` may
 *   be an object (`basisText` is applied)
 * @returns {Record<string, any>}
 */
export function madeFor(generate, over = {}) {
  const description = describe(generate);
  const { basis: given = REAL, ...rest } = over;
  const basis = typeof given === 'string' ? given : basisText(given);
  const key = generateKey(description, basis);
  const video = description.kind === 'video';
  const ext = description.kind === 'speech' ? 'wav' : video ? 'mp4' : 'png';
  return {
    ...{ file: `/p/.nearedit/generate/${key}.${ext}`, key, kind: description.kind },
    ...{ width: 1280, height: 720, duration: video ? 4 : 0, seed: description.seed ?? 0 },
    ...{ backend: 'comfyui', preset: 'still', cached: false, standIn: false, basis },
    ...{ model: 'Test Diffusion 1', license: 'OpenRAIL', note: '', clipId: '' },
    ...rest,
  };
}

/**
 * The stand-in card of a description, as `POST /generate/standin` answers.
 * @param {any} generate
 * @param {Record<string, any>} [over]
 * @returns {Record<string, any>}
 */
export function cardFor(generate, over = {}) {
  const description = describe(generate);
  const basis = basisText(CARD);
  const key = generateKey(description, basis);
  return {
    ...madeFor(generate, { basis }),
    ...{ file: `/p/.nearedit/generate/${key}.png`, key, duration: 0, backend: 'standin' },
    ...{ preset: '', standIn: true, model: '', license: '' },
    ...over,
  };
}
