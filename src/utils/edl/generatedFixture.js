/**
 * Fixtures for the tests of generated clips: a timeline with footage, and
 * a described still on it — bare, with its stand-in card, with a take.
 * Not part of the runtime API — import it from tests.
 * @module utils/edl/generatedFixture
 */

import { cardFor, madeFor } from '#utils/generate/testkit.js';
import { insertGenerated } from './generated.js';
import { attachTake } from './generatedTakes.js';
import { newClipIds } from './selection.js';
import { deepFreeze, testClip, testEdl } from './testkit.js';

/** The description the fixtures use. */
export const FOREST = Object.freeze({
  ...{ kind: 'image', prompt: 'a foggy pine forest at dawn, wide shot', seed: 12345 },
});

/**
 * @returns {import('./types.js').Edl} Four seconds of footage and sound at
 *   1280 × 720, an empty video track above
 */
export const empty = () =>
  deepFreeze(
    testEdl(
      { v2: [], v1: [testClip('film', 0, 4)], a1: [testClip('sound', 0, 4)] },
      { resolution: '1280x720' },
    ),
  );

/**
 * A document with one generated clip, and its id.
 * @param {any} [spec]
 * @param {object} [opts] - Of `insertGenerated`
 * @returns {{ edl: import('./types.js').Edl, id: string }}
 */
export function placed(spec = FOREST, opts = {}) {
  const before = empty();
  const edl = deepFreeze(insertGenerated(before, spec, opts));
  return { edl, id: newClipIds(before, edl)[0] };
}

/** @returns {{ edl: import('./types.js').Edl, id: string }} The still with its stand-in card */
export function carded() {
  const { edl, id } = placed();
  return { edl: deepFreeze(attachTake(edl, cardFor(FOREST))), id };
}

/** @returns {{ edl: import('./types.js').Edl, id: string }} The still with a take that is ready */
export function made() {
  const { edl, id } = carded();
  return { edl: deepFreeze(attachTake(edl, madeFor(FOREST))), id };
}
