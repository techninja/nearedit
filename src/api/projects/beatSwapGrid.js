/**
 * Beat grid, pool-clip selection, and cut-list building for beat-swap rebuild.
 * Pure, no I/O.
 * @module api/projects/beatSwapGrid
 */

import { randomUUID } from 'node:crypto';
import { createClip } from '#utils/edl/factory.js';
import { pickPoolClip } from './beatSwapGridCore.js';

export { buildGrid, pickPoolClip } from './beatSwapGridCore.js';

/**
 * Build the ordered cut list from a beat grid, expanding stutter beats.
 * @param {number[]} grid @param {any[]} poolClips
 * @param {{ order: string, seed: number, loop: boolean, transition: string,
 *   transitionDuration: number, stutterBeats: number, stutterCount: number,
 *   holdLast: boolean, totalDuration: number, fps: number }} opts
 * @returns {any[]}
 */
export function buildCuts(grid, poolClips, opts) {
  const {
    order,
    seed,
    loop,
    transition,
    transitionDuration,
    stutterBeats,
    stutterCount,
    holdLast,
    totalDuration,
    fps,
  } = opts;
  /** @type {{ timelineStart: number, timelineEnd: number, poolIndex: number }[]} */
  const cuts = [];
  let poolIndex = 0;
  for (let i = 0; i < grid.length - 1; i++) {
    const start = grid[i],
      end = grid[i + 1];
    if (stutterBeats > 0 && i > 0 && i % stutterBeats === 0) {
      const subDur = (end - start) / stutterCount;
      for (let s = 0; s < stutterCount; s++) {
        cuts.push({
          timelineStart: Math.round((start + s * subDur) * fps) / fps,
          timelineEnd: Math.round((start + (s + 1) * subDur) * fps) / fps,
          poolIndex:
            poolIndex % (loop ? poolClips.length : Math.min(poolClips.length, poolIndex + 1)),
        });
        poolIndex++;
      }
    } else {
      cuts.push({ timelineStart: start, timelineEnd: end, poolIndex });
      poolIndex++;
    }
  }
  if (holdLast && cuts.length)
    cuts[cuts.length - 1].timelineEnd = Math.round(totalDuration * fps) / fps;
  const activeCuts = loop ? cuts : cuts.slice(0, poolClips.length);
  const half = transition === 'dissolve' ? Math.round((transitionDuration / 2) * fps) / fps : 0;
  return activeCuts.map((cut, i) => {
    const src = pickPoolClip(poolClips, cut.poolIndex, /** @type {any} */ (order), seed);
    const isFirst = i === 0,
      isLast = i === activeCuts.length - 1;
    const tlStart = isFirst
      ? cut.timelineStart
      : Math.round((cut.timelineStart - half) * fps) / fps;
    const tlEnd = isLast ? cut.timelineEnd : Math.round((cut.timelineEnd + half) * fps) / fps;
    const duration = tlEnd - tlStart;
    const srcDuration = src.sourceOut - src.sourceIn;
    const cycleOffset =
      Math.floor(cut.poolIndex / poolClips.length) * (cut.timelineEnd - cut.timelineStart);
    const sourceIn = srcDuration > 0 ? (src.sourceIn + cycleOffset) % srcDuration : 0;
    return createClip({
      clipId: `bs_${randomUUID().replace(/-/g, '').slice(0, 10)}`,
      sourceFile: src.sourceFile,
      sourceIn: Math.round(sourceIn * fps) / fps,
      sourceOut: Math.round((sourceIn + duration) * fps) / fps,
      timelineStart: tlStart,
      timelineEnd: tlEnd,
      fadeIn:
        !isFirst && transition === 'dissolve' ? Math.min(transitionDuration, duration / 2) : 0,
      fadeOut:
        !isLast && transition === 'dissolve' ? Math.min(transitionDuration, duration / 2) : 0,
    });
  });
}

/**
 * Build flash/dip overlay clips centred on each interior beat boundary.
 * @param {number[]} grid
 * @param {string|null} flashColor
 * @param {number} transitionDuration
 * @param {number} fps
 * @returns {any[]}
 */
export function buildFlashClips(grid, flashColor, transitionDuration, fps) {
  if (!flashColor) return [];
  return grid.slice(1, -1).map((beatTime) => {
    const halfTd = Math.round((transitionDuration / 2) * fps) / fps;
    return createClip({
      clipId: `bf_${randomUUID().replace(/-/g, '').slice(0, 10)}`,
      sourceFile: '',
      sourceIn: 0,
      sourceOut: transitionDuration,
      timelineStart: Math.round((beatTime - halfTd) * fps) / fps,
      timelineEnd: Math.round((beatTime + halfTd) * fps) / fps,
      fadeIn: halfTd,
      fadeOut: halfTd,
      generator: { type: 'solid', seed: 0, params: { color: flashColor } },
    });
  });
}
