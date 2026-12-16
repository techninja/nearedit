/**
 * Resolve which pool slot of a beat-swap composition is active at a given
 * timeline time. Isomorphic — used by both the browser preview and the
 * server render.
 * @module utils/compositions/beatSwapSlot
 */

import { resolveBeatSwapParams } from './beatSwap.js';

/**
 * Deterministic integer from a seed and index (xorshift-based).
 * @param {number|string} seed
 * @param {number} idx
 * @returns {number} Non-negative integer
 */
function seededRandom(seed, idx) {
  let h = (Number(seed) ^ 0xdeadbeef) + idx * 2654435761;
  h ^= h >>> 16;
  h = Math.imul(h, 0x45d9f3b);
  h ^= h >>> 16;
  return h >>> 0;
}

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
    if (track.type !== 'audio') continue;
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
/**
 * The pool slot and local time that should be visible at `time`.
 * Returns `null` when the pool is empty or beats are not yet available.
 * @param {any} clip
 * @param {any} compEntry
 * @param {any} doc
 * @param {number} time
 * @param {(path: string) => number[]} beatsOf
 * @returns {{ compositionId: string, localTime: number } | null}
 */
export function beatSwapSlotAt(clip, compEntry, doc, time, beatsOf) {
  const params = resolveBeatSwapParams(compEntry?.params);
  const pool = compEntry?.params?.pool;
  if (!Array.isArray(pool) || !pool.length) return null;

  const every = Number(params.every) || 1;
  const start = clip.timelineStart ?? 0;
  const end = clip.timelineEnd ?? Infinity;

  const beats = beatsInRange(doc, start, end, beatsOf);
  const grid = beats.length ? beats.filter((_, i) => i % every === 0) : [];

  // Which grid beat are we on or past?
  // -1 means we are before the first beat (pre-roll region at the clip start).
  const rawIdx = grid.length ? grid.findLastIndex((t) => t <= time) : -1;
  const idx = rawIdx < 0 ? 0 : rawIdx;

  const slotIdx =
    params.order === 'ping-pong'
      ? pingPong(idx, pool.length)
      : params.order === 'random'
        ? seededRandom(params.seed, idx) % pool.length
        : idx % pool.length;

  const compositionId = pool[slotIdx].compositionId;

  // Local time within the slot's composition.
  // Before the first beat, use the clip's own start so timeSinceBeat is never negative.
  const beatStart = rawIdx < 0 ? start : (grid[idx] ?? start);
  const timeSinceBeat = time - beatStart; // seconds into this slot
  let localTime;
  if (params.playMode === 'restart') {
    localTime = timeSinceBeat;
  } else if (params.playMode === 'random') {
    // Seed by slot index so it's deterministic but different each visit.
    const seed = Number(params.seed || 0) * 1000 + idx;
    localTime = (seededRandom(seed, slotIdx) / 0xffffffff) * 10 + timeSinceBeat; // random offset 0..10s
  } else {
    // 'continue': accumulate the actual duration of each previous visit to this slot.
    let accumulated = 0;
    for (let i = 0; i < idx; i++) {
      const si =
        params.order === 'ping-pong'
          ? pingPong(i, pool.length)
          : params.order === 'random'
            ? seededRandom(params.seed, i) % pool.length
            : i % pool.length;
      if (si === slotIdx) {
        const visitStart = grid[i];
        const visitEnd = grid[i + 1] ?? end;
        accumulated += visitEnd - visitStart;
      }
    }
    localTime = accumulated + timeSinceBeat;
  }

  return { compositionId, localTime };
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
