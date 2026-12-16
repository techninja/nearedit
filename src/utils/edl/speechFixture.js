/**
 * Fixtures for the tests of narration: a script of three paragraphs, a
 * timeline to put it on, and takes as a speech engine makes them. Not part
 * of the runtime API — import it from tests.
 * @module utils/edl/speechFixture
 */

import { madeFor } from '#utils/generate/testkit.js';
import { insertSpeech } from './speech.js';
import { newClipIds } from './selection.js';
import { clipOf, deepFreeze, testClip, testEdl } from './testkit.js';

export const SCRIPT = `Every edit starts with a cut.

A timeline is a promise about time: each clip says when
it begins and how long it lasts.

Sound carries more than people think.`;
export const PARAGRAPHS = [
  'Every edit starts with a cut.',
  'A timeline is a promise about time: each clip says when it begins and how long it lasts.',
  'Sound carries more than people think.',
];
const VOICE = { backend: 'kokoro', revision: 'k1' };

/** @returns {import('./types.js').Edl} Footage with its sound, and two empty audio tracks */
export const timeline = () =>
  deepFreeze(
    testEdl(
      { v1: [testClip('film', 0, 20)], a1: [testClip('sound', 0, 20)], a2: [], a3: [] },
      { resolution: '1280x720' },
    ),
  );

/**
 * What a speech engine made for a clip as it is described now.
 * @param {any} clip - A speech clip
 * @param {number} duration - Seconds that were said
 * @param {object} [more] - Further fields of the result
 * @returns {Record<string, any>}
 */
export const spoken = (clip, duration, more = {}) =>
  madeFor(
    { kind: 'speech', ...clip.generate },
    { duration, width: 0, height: 0, backend: 'kokoro', basis: VOICE, ...more },
  );

/**
 * @param {any} edl
 * @param {string[]} ids
 * @returns {number[][]} Where each clip is, in frames at 30 a second: [start, end]
 */
export const spans = (edl, ids) =>
  ids.map((id) => {
    const clip = clipOf(edl, id);
    return [Math.round(clip.timelineStart * 30), Math.round(clip.timelineEnd * 30)];
  });

/**
 * The script on a timeline, with the ids of its clips.
 * @param {object} [opts] - Of `insertSpeech`
 * @param {any} [before]
 * @returns {{ edl: import('./types.js').Edl, ids: string[] }}
 */
export function narrated(opts = {}, before = timeline()) {
  const edl = deepFreeze(insertSpeech(before, SCRIPT, { voice: 'af_heart', ...opts }));
  return { edl, ids: newClipIds(before, edl) };
}
