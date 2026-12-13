/**
 * Frame version helpers for the preview stream cache.
 * Extracted from preview-stream-cache.js to keep each module under the line limit.
 * Server-side only.
 * @module api/preview-stream-versions
 */

import { createHash } from 'node:crypto';

/**
 * Compute the cache key for one frame.
 * `frameVersion` captures the edit state relevant to this specific frame —
 * the adaptation's own updatedAt plus the updatedAt of any composition
 * visible at this frame. This gives per-clip invalidation: changing a
 * beat-swap composition only invalidates frames within its time range.
 * @param {string} adaptationId
 * @param {string} frameVersion - per-frame version string from buildFrameVersionFn
 * @param {number} frameIdx
 * @param {number} width
 * @param {number} height
 * @returns {string} 12-char hex prefix
 */
export function frameHash(adaptationId, frameVersion, frameIdx, width, height) {
  return createHash('sha1')
    .update(`${adaptationId}|${frameVersion}|${frameIdx}|${width}x${height}`)
    .digest('hex')
    .slice(0, 12);
}

/**
 * Build a function that returns the version string for a given frame index.
 * Frames covered by a composition clip include that composition's updatedAt;
 * frames outside any composition use only the adaptation's updatedAt.
 * This enables per-clip cache invalidation without rebuilding the whole timeline.
 *
 * @param {string} adaptationUpdatedAt
 * @param {number} fps
 * @param {any[]} tracks - adaptation EDL tracks
 * @param {Map<string, string>} compositionVersions - compositionId → updatedAt
 * @returns {(frameIdx: number) => string}
 */
export function buildFrameVersionFn(adaptationUpdatedAt, fps, tracks, compositionVersions) {
  /** @type {[number, number, string][]} */
  const intervals = [];
  for (const track of tracks) {
    for (const clip of track.clips || []) {
      const compId = clip.composition?.compositionId;
      if (!compId) continue;
      const compUpdatedAt = compositionVersions.get(compId) ?? '';
      if (!compUpdatedAt) continue;
      const start = Math.round((clip.timelineStart || 0) * fps);
      const end = Math.round(
        (clip.timelineEnd ?? (clip.timelineStart || 0) + (clip.duration || 0)) * fps,
      );
      if (end > start) intervals.push([start, end, compUpdatedAt]);
    }
  }
  if (intervals.length === 0) return () => adaptationUpdatedAt;
  return (frameIdx) => {
    for (const [start, end, compVer] of intervals) {
      if (frameIdx >= start && frameIdx < end) return `${adaptationUpdatedAt}|${compVer}`;
    }
    return adaptationUpdatedAt;
  };
}

/**
 * Scan a cache index and return contiguous cached frame ranges for the
 * current edit state. Uses per-frame version strings for accurate
 * per-clip invalidation.
 * @param {(hash: string) => boolean} hasHash
 * @param {string} adaptationId
 * @param {(frameIdx: number) => string} frameVersionFn
 * @param {number} totalFrames
 * @param {number} w
 * @param {number} h
 * @returns {{ ranges: [number, number][], filled: number }}
 */
export function cachedRanges(hasHash, adaptationId, frameVersionFn, totalFrames, w, h) {
  const ranges = [];
  let filled = 0;
  let rangeStart = -1;
  let prev = -1;
  for (let i = 0; i < totalFrames; i++) {
    const hash = frameHash(adaptationId, frameVersionFn(i), i, w, h);
    if (hasHash(hash)) {
      filled++;
      if (rangeStart < 0) rangeStart = i;
      prev = i;
    } else {
      if (rangeStart >= 0) {
        ranges.push([rangeStart, prev]);
        rangeStart = -1;
      }
    }
  }
  if (rangeStart >= 0) ranges.push([rangeStart, prev]);
  return { ranges, filled };
}
