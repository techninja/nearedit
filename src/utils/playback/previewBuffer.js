/**
 * LRU bitmap buffer for the client-side preview stream.
 * Holds decoded ImageBitmaps keyed by frame index, evicts old frames,
 * and notifies callers when a new bitmap arrives.
 * Browser only — uses ImageBitmap.
 * @module utils/playback/previewBuffer
 */

/** Maximum frames in the LRU cache. */
const MAX_BUFFER = 360;

/**
 * Create a bitmap buffer.
 * @param {{
 *   getPlayFps: () => number,
 *   getBufferFrames: () => number,
 *   getPrerollStartIdx: () => number,
 *   getLoopRange: () => { start: number, end: number },
 *   onBitmap: (frameIdx: number, bitmap: ImageBitmap, ms: object) => void,
 * }} opts
 */
export function createPreviewBuffer(opts) {
  /** @type {Map<number, { bitmap: ImageBitmap, ms: object }>} */
  const buffer = new Map();

  function countAhead() {
    const start = opts.getPrerollStartIdx();
    const count = opts.getBufferFrames();
    let have = 0;
    for (let i = start; i < start + count; i++) {
      if (buffer.has(i)) have++;
    }
    return have;
  }

  function evict(playIdx) {
    if (buffer.size <= MAX_BUFFER) return;
    const { start: loopStart, end: loopEnd } = opts.getLoopRange();
    const bufferFrames = opts.getBufferFrames();
    const sorted = [...buffer.keys()].sort((a, b) => {
      const aPriority = a < playIdx ? playIdx - a : (a - playIdx) * 10000;
      const bPriority = b < playIdx ? playIdx - b : (b - playIdx) * 10000;
      return bPriority - aPriority;
    });
    for (const idx of sorted) {
      if (buffer.size <= MAX_BUFFER) break;
      if (loopStart >= 0 && idx >= loopStart && idx <= loopEnd) continue;
      if (idx > playIdx && idx <= playIdx + bufferFrames) continue;
      buffer.get(idx)?.bitmap.close();
      buffer.delete(idx);
    }
  }

  function onBitmapReady(time, bitmap, ms) {
    const fps = opts.getPlayFps();
    const frameIdx = Math.round(time * fps);
    buffer.get(frameIdx)?.bitmap.close();
    buffer.set(frameIdx, { bitmap, ms });
    opts.onBitmap(frameIdx, bitmap, ms);
  }

  return {
    buffer,
    countAhead,
    evict,
    onBitmapReady,
    clear() {
      for (const { bitmap } of buffer.values()) bitmap.close();
      buffer.clear();
    },
  };
}
