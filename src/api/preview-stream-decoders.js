/**
 * Sequential decoder pool for the preview stream.
 *
 * For preroll and play, frames are requested in ascending order. Instead of
 * spawning a new FFmpeg process per frame (cold seek each time), this module
 * keeps one FFmpeg process open per source file and reads frames sequentially.
 *
 * A decoder is reused when the next requested frame immediately follows the
 * last one read (within MAX_SKIP frames — small gaps are cheaper to skip
 * through than to re-seek). Outside that window a new decoder is opened with
 * a fresh seek.
 *
 * Server-side only.
 * @module api/preview-stream-decoders
 */

import { openDecoder } from './render/canvas/pipes.js';

/** Frames we'll skip through rather than re-seek. */
const MAX_SKIP = 4;

/**
 * @typedef {{
 *   decoder: ReturnType<typeof openDecoder>,
 *   nextFrame: number
 * }} Entry
 */

/**
 * Create a pool of sequential decoders for one preview session.
 * Call `closeAll()` when the session ends.
 */
export function createSequentialDecoderPool() {
  /** @type {Map<string, Entry>} keyed by `${sourceFile}:${slot}` */
  const pool = new Map();

  /**
   * Get the next RGBA frame for a source at `frameIdx` in render `slot`.
   * Each slot maintains its own sequential position so parallel renders
   * of the same file don't interfere.
   *
   * @param {string} sourceFile
   * @param {number} frameIdx - Integer frame index into the source file
   * @param {number} slot - Parallel render lane (0..PARALLEL_RENDERS-1)
   * @param {{ args: string[], width: number, height: number }} spec
   * @returns {Promise<Buffer|null>}
   */
  async function read(sourceFile, frameIdx, slot, spec) {
    const key = `${sourceFile}:${slot}`;
    const existing = pool.get(key);

    if (existing) {
      const gap = frameIdx - existing.nextFrame;
      if (gap >= 0 && gap <= MAX_SKIP) {
        for (let i = 0; i < gap; i++) {
          const skipped = await existing.decoder.next();
          if (!skipped) {
            existing.decoder.close();
            pool.delete(key);
            break;
          }
          existing.nextFrame++;
        }
        const entry = pool.get(key);
        if (entry && entry.nextFrame === frameIdx) {
          const pixels = await entry.decoder.next();
          if (pixels) {
            entry.nextFrame++;
            return pixels;
          }
          entry.decoder.close();
          pool.delete(key);
          return null;
        }
      } else {
        existing.decoder.close();
        pool.delete(key);
      }
    }

    const decoder = openDecoder(spec);
    const pixels = await decoder.next();
    if (!pixels) {
      decoder.close();
      return null;
    }
    pool.set(key, { decoder, nextFrame: frameIdx + 1 });
    return pixels;
  }

  /** Close all open decoders. Call on session close or large seek jump. */
  function closeAll() {
    for (const entry of pool.values()) entry.decoder.close();
    pool.clear();
  }

  return { read, closeAll };
}
