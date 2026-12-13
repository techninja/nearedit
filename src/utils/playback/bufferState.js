/**
 * Shared signal: the preview stream's buffer fill state and cache fill state.
 * The surface writes it; the timeline stage reads it on the next draw.
 * @module utils/playback/bufferState
 */

/**
 * @typedef {{ filling: boolean, fill: number, startIdx: number, fps: number, bufferFrames: number, requested: number, bufferedFrames: Set<number>, renderingFrames: Set<number> }} BufferState
 * @typedef {{ filled: number, totalFrames: number, ranges: [number, number][], filling?: boolean, invalidatedRanges?: [number, number][] }} CacheState
 */

/** @type {BufferState} */
let state = { filling: false, fill: 1, startIdx: 0, fps: 30, bufferFrames: 90 };
/** @type {CacheState} */
let cacheState = { filled: 0, totalFrames: 0, ranges: [] };
/** @type {Set<() => void>} */
const listeners = new Set();
/** @type {Set<() => void>} */
const cacheListeners = new Set();

/** @param {BufferState} s */
export function setBufferState(s) {
  state = s;
  for (const fn of listeners) fn();
}

/** @returns {BufferState} */
export function getBufferState() {
  return state;
}

/**
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function onBufferFill(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @param {CacheState} s */
export function setCacheState(s) {
  cacheState = s;
  for (const fn of cacheListeners) fn();
}

/** @returns {CacheState} */
export function getCacheState() {
  return cacheState;
}

/**
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function onCacheFill(listener) {
  cacheListeners.add(listener);
  return () => cacheListeners.delete(listener);
}
