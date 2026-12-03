/**
 * Resolve which pool slot of a beat-swap composition is active at a given
 * timeline time. Isomorphic — used by both the browser preview and the
 * server render.
 * @module utils/compositions/beatSwapSlot
 */

import { resolveBeatSwapParams } from './beatSwap.js';

/**
 * Beat times of the audio clips in `doc` that overlap `[start, end)`,
 * translated to timeline seconds. Uses the `beats` lookup supplied by the
 * host (browser: sidecar cache; server: sidecar file).
 * @param {any} doc
 * @param {number} start - Timeline seconds
 * @param {number} end   - Timeline seconds
 * @param {(path: string) => number[]} beatsOf
 * @returns {number[]} Sorted timeline beat times
 */
function beatsInRange(doc, start, end, beatsOf) {
  const times = [];
  for (const track of doc.tracks) {
    if (track.type !== 'audio' || track.muted) continue;
    for (const clip of track.clips) {
      if (!clip.sourceFile) continue;
      if (clip.timelineEnd <= start || clip.timelineStart >= end) continue;
      for (const beat of beatsOf(clip.sourceFile)) {
        if (beat < clip.sourceIn || beat > clip.sourceOut) continue;
        const t = clip.timelineStart + (beat - clip.sourceIn);
        if (t >= start && t < end) times.push(t);
      }
    }
  }
  return times.sort((a, b) => a - b);
}

/**
 * The compositionId of the pool slot that should be visible at `time`.
 * Returns `null` when the pool is empty or beats are not yet available.
 * @param {any} clip       - The beat-swap composition clip (with `.composition.compositionId`)
 * @param {any} compEntry  - The composition entry from the project (`{ params, kind }`)
 * @param {any} doc        - The parent EDL document
 * @param {number} time    - Current timeline seconds
 * @param {(path: string) => number[]} beatsOf
 * @returns {string|null}
 */
export function beatSwapSlotAt(clip, compEntry, doc, time, beatsOf) {
  const params = resolveBeatSwapParams(compEntry?.params);
  const pool = compEntry?.params?.pool;
  if (!Array.isArray(pool) || !pool.length) return null;

  const every = Number(params.every) || 1;
  const start = clip.timelineStart ?? 0;
  const end = clip.timelineEnd ?? Infinity;

  const beats = beatsInRange(doc, start, end, beatsOf);
  if (!beats.length) return pool[0].compositionId;

  // Filter to every Nth beat
  const grid = beats.filter((_, i) => i % every === 0);
  if (!grid.length) return pool[0].compositionId;

  // Which grid beat are we on or past?
  let idx = grid.findLastIndex((t) => t <= time);
  if (idx < 0) idx = 0;

  const slotIdx = params.order === 'ping-pong'
    ? pingPong(idx, pool.length)
    : idx % pool.length;

  return pool[slotIdx].compositionId;
}

/**
 * @param {number} i
 * @param {number} len
 * @returns {number}
 */
function pingPong(i, len) {
  if (len <= 1) return 0;
  const cycle = (len - 1) * 2;
  const pos = i % cycle;
  return pos < len ? pos : cycle - pos;
}
