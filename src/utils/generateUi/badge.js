/**
 * The badge of generated clips on the timeline: "Stand-in" on a clip that
 * shows its card (or silence), the percentage while its take is being
 * generated, "Out of date" on a clip whose take was made from an earlier
 * description, and an exclamation mark when generating failed. A clip
 * whose take is what it asks for carries none — its credit says that it
 * was generated. Registered with the timeline's badge registry; the
 * timeline draws again whenever a job's state changes.
 * @module utils/generateUi/badge
 */

import { generateState, isGeneratedClip } from '#utils/edl/index.js';
import { badgesChanged, registerClipBadge } from '#utils/timeline/badges.js';
import { statusOf } from './clipStatus.js';
import { generateUi } from './state.js';

/** @typedef {import('#utils/timeline/badges.js').ClipBadge} ClipBadge */

const ID = 'generate';
const WHERE = 'see Inspector ▸ Generated';

/**
 * The badge of a clip.
 * @param {any} clip
 * @param {import('./state.js').ClipJob|null|undefined} job
 * @param {import('./state.js').Connected} connected
 * @returns {ClipBadge|null} null for a clip that is not generated, and for one that is ready
 */
export function generateBadge(clip, job, connected) {
  if (!isGeneratedClip(clip)) return null;
  const status = statusOf(clip, job, connected);
  const title = `${status.text} — ${WHERE}`;
  if (status.stage === 'ready') return null;
  if (status.stage === 'making') {
    const text = status.counted ? `Gen ${Math.round(status.progress)}%` : 'Gen…';
    return { id: ID, text, tone: 'busy', title: status.text };
  }
  if (status.stage === 'failed') return { id: ID, text: 'Gen !', tone: 'warn', title };
  // Also after a cancelled request: the badge says what the clip plays.
  const text = generateState(clip) === 'stale' ? 'Out of date' : 'Stand-in';
  return { id: ID, text, tone: 'warn', title };
}

/**
 * Show the badge on the timeline.
 * @returns {() => void} Take it away again
 */
export function registerGenerateBadge() {
  const remove = registerClipBadge((clip) => {
    if (!clip.generate) return null; // most clips: nothing more is looked at
    const { byClip, connected } = generateUi.get();
    return generateBadge(clip, byClip[clip.clipId], connected);
  });
  const stop = generateUi.subscribe(() => badgesChanged());
  return () => {
    stop();
    remove();
  };
}
