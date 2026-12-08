/**
 * Beat-time helpers shared by flash/dissolve transition logic.
 * Pure, isomorphic.
 * @module utils/compositions/beatSwapTimes
 */

/**
 * Beat times within the beat-swap clip's window, converted to comp-local
 * seconds (relative to the composition's own timeline, not the parent).
 * @param {any} clip - The beat-swap composition clip in the parent doc
 * @param {any} doc  - The parent EDL
 * @param {(path: string) => number[]} beatsOf
 * @returns {number[]} Sorted comp-local beat times (interior boundaries only)
 */
export function localBeatTimes(clip, doc, beatsOf) {
  const start = clip.timelineStart ?? 0;
  const end = clip.timelineEnd ?? Infinity;
  const sourceIn = Math.max(0, clip.sourceIn ?? 0);
  const times = [];
  for (const track of doc.tracks || []) {
    if (track.type !== 'audio' || track.muted) continue;
    for (const c of track.clips || []) {
      if (!c.sourceFile) continue;
      if (c.timelineEnd <= start || c.timelineStart >= end) continue;
      for (const beat of beatsOf(c.sourceFile)) {
        if (beat < c.sourceIn || beat > c.sourceOut) continue;
        const tl = c.timelineStart + (beat - c.sourceIn);
        if (tl > start && tl < end) times.push(sourceIn + (tl - start));
      }
    }
  }
  return times.sort((a, b) => a - b);
}

/**
 * Smooth bell-curve alpha: peaks at 1.0 on the beat, fades with a
 * cosine ease so it reads as a flash of light rather than a hard cut.
 * @param {number} outerLocalTime
 * @param {number} beatLocalTime
 * @param {number} half
 * @returns {number}
 */
export function flashAlpha(outerLocalTime, beatLocalTime, half) {
  const dist = Math.abs(outerLocalTime - beatLocalTime);
  if (dist >= half) return 0;
  return 0.5 * (1 + Math.cos((Math.PI * dist) / half));
}
