/**
 * Buffer-change notification for the client-side preview stream.
 * Extracted from previewStreamState.js.
 * Browser only.
 * @module utils/playback/previewStreamNotify
 */

/**
 * Fire bufferCallback with current state; resolve the preroll gate when full.
 * @param {object} s - stream state object
 * @param {{ countAhead: () => number, buffer: Map<number, any> }} buf
 */
export function notifyBuffer(s, buf) {
  if (!s.bufferCallback) return;
  const have = buf.countAhead();
  const fill = Math.min(1, have / s.bufferFrames);
  const bufferedFrames = new Set(buf.buffer.keys());
  const base = {
    fill,
    startIdx: s.prerollStartIdx,
    fps: s.playFps,
    bufferFrames: s.bufferFrames,
    requested: s.requested,
    bufferedFrames,
    renderingFrames: s.renderingFrames,
  };
  if (s.filling) {
    s.bufferCallback({ filling: true, ...base });
    if (have >= s.bufferFrames && s.prerollResolve) {
      const resolve = s.prerollResolve;
      s.prerollResolve = null;
      s.filling = false;
      s.bufferCallback({ filling: false, fill: 1, ...base });
      resolve();
    }
  } else {
    s.bufferCallback({ filling: false, ...base });
  }
}
