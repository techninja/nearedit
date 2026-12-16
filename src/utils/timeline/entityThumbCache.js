/**
 * Entity frame cache — per-clip rendered thumbnails from the server.
 * Mirrors thumbCache.js: a missing frame is requested in the background
 * and the timeline redraws when it arrives.
 *
 * Frames are fetched from `GET /api/previews/entity` and decoded to
 * `ImageBitmap` for zero-copy drawing on the canvas.
 * @module utils/timeline/entityThumbCache
 */

import { query } from '#utils/api/http.js';

/** Frames kept in memory. */
const MAX_FRAMES = 400;
/** Requests in flight at once. */
const MAX_LOADING = 4;

/**
 * @typedef {Object} EntityFrame
 * @property {ImageBitmap|null} bitmap
 * @property {'queued'|'loading'|'ready'|'error'} state
 */

/** @type {Map<string, EntityFrame>} key → frame */
const frames = new Map();
/** @type {string[]} Keys waiting to load, newest last (pop = newest first) */
const queue = [];
let loading = 0;
/** @type {Set<() => void>} */
const listeners = new Set();

function pump() {
  while (loading < MAX_LOADING && queue.length) {
    const key = queue.pop();
    const entry = frames.get(key);
    if (!entry || entry.state !== 'queued') continue;
    loading++;
    entry.state = 'loading';
    fetch(key)
      .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((blob) => createImageBitmap(blob))
      .then((bitmap) => {
        entry.state = 'ready';
        entry.bitmap = bitmap;
        for (const fn of listeners) fn();
      })
      .catch(() => {
        entry.state = 'error';
      })
      .finally(() => {
        loading--;
        pump();
      });
  }
}

function evict() {
  for (const key of frames.keys()) {
    if (frames.size <= MAX_FRAMES) return;
    const e = frames.get(key);
    if (e.state !== 'loading') {
      e.bitmap?.close();
      frames.delete(key);
    }
  }
}

/**
 * The entity frame for one clip at a given time, requesting it when absent.
 * @param {string} clipId
 * @param {string} projectId
 * @param {string} adaptationId
 * @param {number} time - Seconds within the clip (0 = clip start)
 * @param {number} w
 * @param {number} h
 * @returns {EntityFrame}
 */
export function getEntityFrame(clipId, projectId, adaptationId, time, w, h) {
  const url =
    `/api/previews/entity` +
    query({ projectId, adaptationId, clipId, time: time.toFixed(3), w, h });
  const known = frames.get(url);
  if (known) {
    frames.delete(url);
    frames.set(url, known);
    return known;
  }
  const entry = { bitmap: null, state: /** @type {EntityFrame['state']} */ ('queued') };
  frames.set(url, entry);
  queue.push(url);
  evict();
  pump();
  return entry;
}

/**
 * Be told when a frame has finished loading (to redraw).
 * @param {() => void} listener
 * @returns {() => void} unsubscribe
 */
export function onEntityFrameLoaded(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
