/**
 * Documents for thumbnails. A thumbnail in the Create tab is the real
 * thing: a one-clip document drawn by the compositor on a small canvas.
 * This builds those documents — a generator with its defaults or a
 * preset, or a text preset — at the open document's resolution, so every
 * length scales down exactly as it will in the frame. Pure and isomorphic.
 * @module utils/create/thumbDoc
 */

import { updateClip } from '#utils/edl/clipEdit.js';
import { createEdl, parseResolution } from '#utils/edl/factory.js';
import { insertGenerator } from '#utils/edl/generator.js';
import { insertTitle } from '#utils/edl/insert.js';
import { DEFAULT_DURATION } from './placement.js';
import { addTextPreset } from './addText.js';
import { textPreset } from './textPresets.js';

/** Seed used for thumbnails, so a tile always shows the same picture. */
export const THUMB_SEED = 7;

/**
 * @typedef {Object} ThumbSpec
 * @property {any} doc - A one-clip document
 * @property {number} duration - Length of its clip, seconds
 * @property {number} still - The moment shown while the tile is at rest
 */

/**
 * The empty document a thumbnail starts from.
 * @param {{ resolution?: string, fps?: number }} [like] - The open document
 * @returns {any}
 */
function blank(like = {}) {
  return createEdl({
    resolution: like.resolution || '1920x1080',
    fps: like.fps > 0 ? like.fps : 30,
  });
}

/**
 * @param {{ type: string, params?: Record<string, any>, seed?: number }} item
 * @param {{ resolution?: string, fps?: number }} [like]
 * @returns {ThumbSpec}
 */
export function generatorThumb(item, like) {
  const doc = insertGenerator(
    blank(like),
    { type: item.type, params: item.params, seed: item.seed ?? THUMB_SEED },
    { time: 0, duration: DEFAULT_DURATION },
  );
  // Past the middle: particles have had time to fill the frame.
  return { doc, duration: DEFAULT_DURATION, still: DEFAULT_DURATION * 0.6 };
}

/**
 * A text style's thumbnail is framed closer than the frame it will sit in:
 * the title is drawn in the middle and enlarged, so its look can be read
 * on a small tile. Font, colours, box and animation are the real ones.
 * @param {string} id - A text preset
 * @param {{ resolution?: string, fps?: number }} [like]
 * @returns {ThumbSpec}
 */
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
  // In the middle: after the entrance, before the exit.
  return { doc, duration, still: duration / 2 };
}

/** @type {WeakMap<object, { x: number, y: number, width: number, height: number }>} */
const crops = new WeakMap();

/**
 * Frame a thumbnail closer: show only a part of its document's frame (a
 * brand element sits low in a corner; its tile shows that corner).
 * @param {any} doc - A thumbnail's document
 * @param {{ x: number, y: number, width: number, height: number }} rect - Output
 *   pixels, in the frame's own shape
 * @returns {any} The same document
 */
export function cropThumb(doc, rect) {
  crops.set(doc, rect);
  return doc;
}

/**
 * @param {any} doc
 * @returns {{ x: number, y: number, width: number, height: number }|null} The
 *   part of the frame its thumbnail shows; null for all of it
 */
export const thumbCrop = (doc) => (doc && typeof doc === 'object' && crops.get(doc)) || null;

/** Colours, numbers and beat interval for the beat-swap animated tile. */
const BEAT_COLOURS = ['#e63946', '#2a9d8f', '#e9c46a', '#457b9d'];
const BEAT_INTERVAL = 0.25; // seconds per colour

/**
 * A beat-swap tile thumbnail: four solid-colour clips cycling on beat
 * boundaries, a drum icon flashing on each, and beat numbers 1–4.
 * @param {{ resolution?: string, fps?: number }} [like]
 * @returns {ThumbSpec}
 */
export function beatSwapThumb(like) {
  const duration = BEAT_COLOURS.length * BEAT_INTERVAL;
  let doc = blank(like);
  // Track 0 (back): solid colour per beat — insert all 4 on the same track
  const bgTrackId = doc.tracks[0]?.trackId;
  BEAT_COLOURS.forEach((color, i) => {
    doc = insertGenerator(
      doc,
      { type: 'solid', params: { color }, seed: THUMB_SEED },
      { time: i * BEAT_INTERVAL, duration: BEAT_INTERVAL, trackId: bgTrackId },
    );
  });
  // Track 1: drum icon — insert first to get its track ID, reuse for the rest
  const iconParams = { icon: 'drum', filled: false, stroke: '#ffffff', strokeWidth: 2, size: 0.12, position: { x: 0.18, y: 0.78 } };
  doc = insertGenerator(doc, { type: 'icon', params: iconParams, seed: THUMB_SEED }, { time: 0, duration: BEAT_INTERVAL });
  const iconTrackId = doc.tracks.find((t) => t.clips.some((c) => c.generator?.type === 'icon'))?.trackId;
  for (let i = 1; i < BEAT_COLOURS.length; i++) {
    doc = insertGenerator(doc, { type: 'icon', params: iconParams, seed: THUMB_SEED }, { time: i * BEAT_INTERVAL, duration: BEAT_INTERVAL, trackId: iconTrackId });
  }
  // Track 2: beat number — insert first to get its track ID, reuse for the rest
  const numText = (n) => ({ content: String(n), fontSize: 480, color: '#ffffff', bold: true, align: 'center', animateIn: { style: 'none' }, animateOut: { style: 'none' } });
  doc = insertTitle(doc, { text: numText(1), time: 0, duration: BEAT_INTERVAL });
  const numTrackId = doc.tracks.find((t) => t.clips.some((c) => c.text?.content === '1'))?.trackId;
  for (let i = 1; i < BEAT_COLOURS.length; i++) {
    doc = insertTitle(doc, { text: numText(i + 1), time: i * BEAT_INTERVAL, duration: BEAT_INTERVAL, trackId: numTrackId });
  }
  return { doc, duration, still: 0 };
}

/**
 * Backing-store size of a thumbnail canvas: the output aspect ratio, as
 * large as fits a box.
 * @param {string} resolution - Output size, `WxH`
 * @param {number} [maxWidth=256]
 * @param {number} [maxHeight=144]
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
