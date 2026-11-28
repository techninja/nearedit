/**
 * Filmstrip thumbnails — one JPEG holding `cols` frames side by side, spread
 * evenly over a clip. Cached in `<dataDir>/previews`, keyed by source path +
 * mtime + geometry.
 *
 * Videos are sampled by seeking (one fast seek per frame) rather than by
 * decoding the whole file, which keeps an hour-long clip as quick as a short
 * one — in passes of a few frames, so that a strip of a 4K clip does not
 * hold forty decoders at once (./stripArgs.js). Stills are scaled once and
 * repeated.
 * @module api/previews/thumbnail
 */

import { existsSync, rmSync } from 'node:fs';
import { basename } from 'node:path';
import { createSingleFlight } from '../lib/concurrency.js';
import { getConfig } from '../lib/config.js';
import { run } from '../lib/ffmpeg.js';
import { cacheEntry, produceCacheFile } from '../lib/fileCache.js';
import { describePicture, limitFor, pictureError } from './pictures.js';
import {
  JPEG_OUT,
  TILE_OUT,
  cellTimes,
  decodeArgs,
  joinArgs,
  seekArgs,
  stillArgs,
  stripPasses,
} from './stripArgs.js';

export const THUMB_LIMITS = { cols: [1, 40], height: [16, 360] };
const SEEK_TIMEOUT_MS = 60_000;
const DECODE_TIMEOUT_MS = 5 * 60_000;

const flights = createSingleFlight();

/**
 * Make the strip of a video by seeking, one pass after the other; the tiles
 * of the passes are removed again, whatever happens.
 * @param {string} source
 * @param {{ duration: number, pixels: number }} picture
 * @param {number} cols
 * @param {number} height
 * @param {string} temp - Where the strip is written
 */
async function seekStrip(source, picture, cols, height, temp) {
  const passes = stripPasses(cellTimes(picture.duration, cols), picture.pixels);
  const ffmpeg = (/** @type {string[]} */ args) =>
    run('ffmpeg', args, { timeout: SEEK_TIMEOUT_MS });
  if (passes.length === 1) {
    await ffmpeg([...seekArgs(source, passes[0], height, picture.pixels), ...JPEG_OUT, '-y', temp]);
    return;
  }
  const tiles = passes.map((_, i) => `${temp}.${i}.mkv`);
  try {
    for (const [i, times] of passes.entries()) {
      const seek = seekArgs(source, times, height, picture.pixels);
      await ffmpeg([...seek, ...TILE_OUT, '-y', tiles[i]]);
    }
    await ffmpeg([...joinArgs(tiles), ...JPEG_OUT, '-y', temp]);
  } finally {
    for (const tile of tiles) rmSync(tile, { force: true });
  }
}

/**
 * Return the cached filmstrip of a video or image, generating it if needed.
 * Concurrent requests for the same strip share one ffmpeg run.
 * @param {string} sourcePath - Absolute, already validated
 * @param {{ mtimeMs: number, size: number }} sourceStat
 * @param {{ cols: number, height: number }} geometry - Within THUMB_LIMITS
 * @returns {Promise<string>} Absolute path of the JPEG
 * @throws {import('../lib/httpErrors.js').HttpError} 422 when the file has no usable picture
 */
export async function filmstrip(sourcePath, sourceStat, geometry) {
  const cols = geometry.cols;
  const height = geometry.height - (geometry.height % 2);
  const dir = getConfig().previewsDir;
  const entry = cacheEntry(dir, 'thumb', sourcePath, sourceStat, `${cols}x${height}.jpg`);
  if (existsSync(entry.file)) return entry.file;

  return flights(entry.file, async () => {
    const picture = await describePicture(sourcePath, sourceStat);
    return limitFor(picture.pixels)(async () => {
      const write =
        (/** @type {string[]} */ args, /** @type {number} */ timeout) =>
        (/** @type {string} */ temp) =>
          run('ffmpeg', [...args, ...JPEG_OUT, '-y', temp], { timeout }).then(() => {});
      /** @type {((temp: string) => Promise<void>)[]} */
      const attempts = picture.still
        ? [write(stillArgs(sourcePath, cols, height), SEEK_TIMEOUT_MS)]
        : [
            (temp) => seekStrip(sourcePath, picture, cols, height, temp),
            write(decodeArgs(sourcePath, picture.duration, cols, height), DECODE_TIMEOUT_MS),
          ];
      let failure;
      for (const attempt of attempts) {
        try {
          return await produceCacheFile(entry, attempt);
        } catch (err) {
          // The second way decodes the whole file: say that it came to that, and why.
          const why = String(err?.message || err)
            .trim()
            .split('\n')
            .at(-1);
          if (!failure && attempts.length > 1) {
            console.warn(
              `[previews] ${basename(sourcePath)}: seeking failed (${why}); decoding it all`,
            );
          }
          failure = err;
        }
      }
      throw pictureError(failure, 'Could not make a thumbnail of this file');
    });
  });
}
