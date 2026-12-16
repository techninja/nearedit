/**
 * Documents for thumbnails. A thumbnail in the Create tab is the real
 * thing: a one-clip document drawn by the compositor on a small canvas.
 * This builds those documents at the open document's resolution.
 * Pure and isomorphic.
 * @module utils/create/thumbDoc
 */

import { updateClip } from '#utils/edl/clipEdit.js';
import { createEdl, parseResolution } from '#utils/edl/factory.js';
import { insertGenerator } from '#utils/edl/generator.js';
import { DEFAULT_DURATION } from './placement.js';
import { addTextPreset } from './addText.js';
import { textPreset } from './textPresets.js';

export { beatSwapThumb } from './beatSwapThumb.js';

/** Seed used for thumbnails, so a tile always shows the same picture. */
export const THUMB_SEED = 7;

/**
 * @typedef {Object} ThumbSpec
 * @property {any} doc @property {number} duration @property {number} still
 */

/** @param {{ resolution?: string, fps?: number }} [like] @returns {any} */
function blank(like = {}) {
  return createEdl({
    resolution: like.resolution || '1920x1080',
    fps: like.fps > 0 ? like.fps : 30,
  });
}

/** @param {{ type: string, params?: Record<string, any>, seed?: number }} item @param {{ resolution?: string, fps?: number }} [like] @returns {ThumbSpec} */
export function generatorThumb(item, like) {
  const doc = insertGenerator(
    blank(like),
    { type: item.type, params: item.params, seed: item.seed ?? THUMB_SEED },
    { time: 0, duration: DEFAULT_DURATION },
  );
  return { doc, duration: DEFAULT_DURATION, still: DEFAULT_DURATION * 0.6 };
}

/** @param {string} id @param {{ resolution?: string, fps?: number }} [like] @returns {ThumbSpec} */
export function textThumb(id, like) {
  const preset = textPreset(id);
  const added = addTextPreset(blank(like), id, { time: 0 });
  const close = preset?.close || 1;
  const doc = added.clipId
    ? updateClip(added.edl, added.clipId, {
        transform: { x: 0, y: 0, scaleX: close, scaleY: close },
      })
    : added.edl;
  const duration = preset?.duration || DEFAULT_DURATION;
  return { doc, duration, still: duration / 2 };
}

/** @type {WeakMap<object, { x: number, y: number, width: number, height: number }>} */
const crops = new WeakMap();

/**
 * Frame a thumbnail closer: show only a part of its document's frame.
 * @param {any} doc @param {{ x: number, y: number, width: number, height: number }} rect
 * @returns {any}
 */
export function cropThumb(doc, rect) {
  crops.set(doc, rect);
  return doc;
}

/** @param {any} doc @returns {{ x: number, y: number, width: number, height: number }|null} */
export const thumbCrop = (doc) => (doc && typeof doc === 'object' && crops.get(doc)) || null;

/**
 * Backing-store size of a thumbnail canvas.
 * @param {string} resolution @param {number} [maxWidth=256] @param {number} [maxHeight=144]
 * @returns {{ width: number, height: number }}
 */
export function thumbSize(resolution, maxWidth = 256, maxHeight = 144) {
  const out = parseResolution(resolution);
  const scale = Math.min(maxWidth / out.width, maxHeight / out.height);
  return {
    width: Math.max(1, Math.round(out.width * scale)),
    height: Math.max(1, Math.round(out.height * scale)),
  };
}
