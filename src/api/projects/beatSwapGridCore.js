/**
 * Beat grid and pool-clip selection for beat-swap rebuild. Pure, no I/O.
 * @module api/projects/beatSwapGridCore
 */

/**
 * Build the beat grid from raw beat timestamps.
 * @param {number[]} beats @param {number} sourceIn @param {number} sourceOut
 * @param {number} every @param {number} totalDuration @param {number} fps
 * @returns {number[]}
 */
export function buildGrid(beats, sourceIn, sourceOut, every, totalDuration, fps) {
  const inWindow = beats.filter((b) => b >= sourceIn - 1e-6 && b <= sourceOut + 1e-6);
  const strided = inWindow.filter((_, i) => i % every === 0);
  const offset = -sourceIn;
  const grid = strided
    .map((b) => Math.round((b + offset) * fps) / fps)
    .filter((t) => t < totalDuration - 1e-6);
  if (!grid.length || grid[0] > 1e-6) grid.unshift(0);
  if (grid.at(-1) < totalDuration - 1e-6) grid.push(Math.round(totalDuration * fps) / fps);
  return grid;
}

/**
 * Cycle through pool clips in the requested order.
 * @param {any[]} poolClips @param {number} index
 * @param {'sequence'|'ping-pong'|'random'} order @param {number} seed
 * @returns {any}
 */
export function pickPoolClip(poolClips, index, order, seed) {
  const n = poolClips.length;
  if (order === 'ping-pong') {
    const cycle = 2 * n - 2;
    const pos = cycle > 0 ? index % cycle : 0;
    return poolClips[pos < n ? pos : cycle - pos];
  }
  if (order === 'random') {
    const shuffled = [...poolClips];
    let s = (seed || 0) + 1;
    for (let i = shuffled.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled[index % n];
  }
  return poolClips[index % n];
}
