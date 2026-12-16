/**
 * Buffer-sizing utilities for the client-side preview stream.
 * @module utils/playback/previewStreamUtils
 */

export const BUFFER_TARGET_SECS = 3;
export const MIN_BUFFER_FRAMES = 90;

/**
 * Compute how many frames to buffer based on server render speed.
 * @param {number} fps
 * @param {number} smoothedRenderMs
 * @returns {number}
 */
export function computeBufferFrames(fps, smoothedRenderMs) {
  const targetFrames = Math.ceil(BUFFER_TARGET_SECS * fps);
  const batchesPerSec = 1000 / Math.max(1, smoothedRenderMs);
  const serverThroughput = batchesPerSec * 4;
  const extraFrames = Math.ceil(Math.max(0, fps - serverThroughput) * BUFFER_TARGET_SECS);
  return Math.max(targetFrames + extraFrames, MIN_BUFFER_FRAMES);
}
