/**
 * The generated clips of a render. A render makes nothing — a generation
 * takes minutes — so a clip that still shows its stand-in card, or a take
 * made from an earlier description, is rendered as it is, and the job and
 * the plan say so (GENERATE.md § In the document).
 * @module api/render/generated
 */

import { generateState } from '#utils/generate/index.js';
import { renderableClips } from './scope.js';

/** @param {any} clip @returns {string} What a warning calls the clip */
const named = (clip) =>
  `“${clip.label || clip.generate.prompt || clip.generate.text || clip.clipId}”`;

/**
 * What a render shows that was not generated as asked: the clips that are
 * seen or heard and are still stand-ins, or out of date.
 * @param {{ tracks?: any[] }} edl - A checked document
 * @returns {string[]} One warning per clip, in timeline order
 */
export function generatedWarnings(edl) {
  const waiting = renderableClips(edl)
    .map(({ clip }) => ({ clip, state: generateState(clip) }))
    .filter(({ state }) => state === 'standin' || state === 'stale')
    .sort((a, b) => a.clip.timelineStart - b.clip.timelineStart);
  // A picture's stand-in is a card that can be seen; a narration's is silence.
  const shown = (/** @type {any} */ clip) =>
    clip.generate.kind === 'speech' ? 'it is rendered silent' : 'its card is rendered';
  const warnings = waiting.map(({ clip, state }) =>
    state === 'standin'
      ? `${named(clip)} is still a stand-in: nothing was generated for it yet — ${shown(clip)}`
      : `${named(clip)} is out of date: its take was made from an earlier description — it is rendered as it is`,
  );
  return [...new Set(warnings)];
}
