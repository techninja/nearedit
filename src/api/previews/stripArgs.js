/**
 * The ffmpeg arguments of a filmstrip, and how a strip is cut into passes.
 *
 * A strip samples a video by seeking: one input, and so one decoder, per
 * cell. A decoder of 4K HEVC holds about 290 MB, so forty cells in one
 * ffmpeg took all the memory of a machine. A strip is therefore made in
 * passes — a few cells each, as many as the size of the picture allows —
 * and the passes' tiles are joined at the end.
 * @module api/previews/stripArgs
 */

import { FFMPEG_BASE, HEAVY_PIXELS, scaleFilter } from './pictures.js';

/** How a strip, or a single pass that is the whole strip, is written. */
export const JPEG_OUT = ['-map', '[out]', '-frames:v', '1', '-update', '1', '-q:v', '4'];

/**
 * How the tile of one pass is written: without loss, and with the colour
 * tags of the picture, so that joined tiles look as one pass would have.
 */
export const TILE_OUT = ['-map', '[out]', '-frames:v', '1', '-c:v', 'ffv1', '-f', 'matroska'];

/** Decoders open at once may hold this many pixels between them: four of 4K. */
const OPEN_PIXELS = 34e6;

/** However small the picture, no more decoders than this at once. */
const MAX_OPEN = 8;

/**
 * Threads of each decoder. A decoder holds frames for every thread, and
 * left alone takes one per core: on a large machine that is the memory
 * again. Two reach a frame of a small picture as quickly as more would; a
 * heavy picture gets four — measured on 4K with long gaps between
 * keyframes, two took half as long again — and is made one strip at a time.
 * @param {number} pixels - Width × height of the source
 * @returns {string}
 */
const decoderThreads = (pixels) => (pixels > HEAVY_PIXELS ? '4' : '2');

/**
 * @param {number} cols
 * @returns {string} "[c0][c1]…" — one label per cell
 */
function cellLabels(cols) {
  return Array.from({ length: cols }, (_, i) => `[c${i}]`).join('');
}

/**
 * When each cell of a strip is taken: the middle of `cols` equal parts.
 * @param {number} duration - Seconds
 * @param {number} cols
 * @returns {number[]}
 */
export function cellTimes(duration, cols) {
  return Array.from({ length: cols }, (_, i) => ((i + 0.5) / cols) * duration);
}

/**
 * Cut the cells of a strip into passes that each open only as many
 * decoders as the size of the picture allows: 8 up to 1080p, 4 at 4K, 1
 * at 8K.
 * @param {number[]} times - `cellTimes`
 * @param {number} pixels - Width × height of the source; 0 when unknown
 * @returns {number[][]} The times of each pass, in order
 */
export function stripPasses(times, pixels) {
  const fit = pixels > 0 ? Math.floor(OPEN_PIXELS / pixels) : MAX_OPEN;
  const open = Math.max(1, Math.min(MAX_OPEN, fit));
  const passes = [];
  for (let i = 0; i < times.length; i += open) passes.push(times.slice(i, i + open));
  return passes;
}

/**
 * One seek per cell: the frames at `times`, side by side.
 * @param {string} source
 * @param {number[]} times - Seconds
 * @param {number} height
 * @param {number} [pixels] - Width × height of the source; 0 when unknown
 * @returns {string[]} ffmpeg arguments up to (not including) how it is written
 */
export function seekArgs(source, times, height, pixels = 0) {
  const threads = decoderThreads(pixels);
  const inputs = times.flatMap((time) => [
    ...['-threads', threads, '-ss', time.toFixed(3), '-i', source],
  ]);
  const chains = times.map((_, i) => `[${i}:v:0]${scaleFilter(height)}[c${i}]`);
  const cols = times.length;
  const graph =
    cols === 1
      ? `[0:v:0]${scaleFilter(height)}[out]`
      : `${chains.join(';')};${cellLabels(cols)}hstack=inputs=${cols}[out]`;
  return [...FFMPEG_BASE, ...inputs, '-filter_complex', graph];
}

/**
 * Put the tiles of the passes side by side.
 * @param {string[]} tiles - Their files, in order; at least two
 * @returns {string[]} ffmpeg arguments up to (not including) how it is written
 */
export function joinArgs(tiles) {
  const inputs = tiles.flatMap((tile) => ['-i', tile]);
  const labels = tiles.map((_, i) => `[${i}:v:0]`).join('');
  return [
    ...FFMPEG_BASE,
    ...inputs,
    '-filter_complex',
    `${labels}hstack=inputs=${tiles.length}[out]`,
  ];
}

/**
 * Decode the file from start to end and keep `cols` frames. Slow, but works
 * for files that cannot be seeked or whose picture ends before their sound.
 * @param {string} source
 * @param {number} duration
 * @param {number} cols
 * @param {number} height
 * @returns {string[]}
 */
export function decodeArgs(source, duration, cols, height) {
  const graph = `[0:v:0]fps=${cols}/${duration.toFixed(3)},${scaleFilter(height)},tile=${cols}x1[out]`;
  return [...FFMPEG_BASE, '-i', source, '-filter_complex', graph];
}

/**
 * Scale a still once and repeat it across the strip.
 * @param {string} source
 * @param {number} cols
 * @param {number} height
 * @returns {string[]}
 */
export function stillArgs(source, cols, height) {
  const cells = cellLabels(cols);
  const graph =
    cols === 1
      ? `[0:v:0]${scaleFilter(height)}[out]`
      : `[0:v:0]${scaleFilter(height)},split=${cols}${cells};${cells}hstack=inputs=${cols}[out]`;
  return [...FFMPEG_BASE, '-i', source, '-filter_complex', graph];
}
