/**
 * Preroll logic for the client-side preview stream.
 * Extracted from previewStreamState.js.
 * Browser only.
 * @module utils/playback/previewStreamPreroll
 */

import { computeBufferFrames } from './previewStreamUtils.js';

/**
 * Run the preroll sequence: stop current play, fill the buffer to
 * `bufferFrames` frames ahead of `time`, resolve when ready.
 *
 * Mutates the state object `s` directly.
 *
 * @param {{
 *   s: object,
 *   buf: import('./previewBuffer.js').PreviewBuffer,
 *   stopPlay: () => void,
 *   requestPreroll: (from: number, count?: number) => void,
 * }} ctx
 * @param {number} time
 * @param {number} fps
 * @param {(from: number, count: number) => boolean} cacheCoversWindow
 * @param {((state: object) => void)|null} bufferCallbackFn
 * @returns {Promise<void>}
 */
export function preroll(ctx, time, fps, cacheCoversWindow, bufferCallbackFn) {
  const { s, buf, stopPlay, requestPreroll } = ctx;
  stopPlay();
  s.filling = true;
  s.playFps = fps;
  if (s.smoothedRenderMs > 0) s.bufferFrames = computeBufferFrames(fps, s.smoothedRenderMs);
  s.prerollStartIdx = Math.round(time * fps);
  s.seekFrameIdx = s.prerollStartIdx;
  s.requested = -1;
  bufferCallbackFn?.({
    filling: true,
    fill: 0,
    startIdx: s.prerollStartIdx,
    fps,
    bufferFrames: s.bufferFrames,
  });
  const have = buf.countAhead();
  if (have >= s.bufferFrames) {
    s.filling = false;
    bufferCallbackFn?.({
      filling: false,
      fill: 1,
      startIdx: s.prerollStartIdx,
      fps,
      bufferFrames: s.bufferFrames,
    });
    return Promise.resolve();
  }
  if (cacheCoversWindow(s.prerollStartIdx, s.bufferFrames)) {
    const cacheWarmTarget = Math.min(Math.ceil(s.playFps), s.bufferFrames);
    bufferCallbackFn?.({
      filling: true,
      fill: 0,
      startIdx: s.prerollStartIdx,
      fps,
      bufferFrames: cacheWarmTarget,
    });
    const saved = s.bufferFrames;
    s.bufferFrames = cacheWarmTarget;
    requestPreroll(s.prerollStartIdx, saved);
    return new Promise((resolve) => {
      s.prerollResolve = () => {
        s.bufferFrames = saved;
        resolve();
      };
    });
  }
  requestPreroll(s.prerollStartIdx);
  return new Promise((resolve) => {
    s.prerollResolve = resolve;
  });
}
