/**
 * From the shape of a timeline to what a generator is asked for. A model
 * makes pictures of a few sizes and clips of a few lengths; a preset says
 * which (`limits`), and here the size nearest to the timeline's shape is
 * chosen, and the number of frames for a wished length. Isomorphic and pure.
 * Contract: docs/app-spec/GENERATE.md § Presets, "limits".
 * @module utils/generate/size
 */

import { isPlainObject } from '#utils/edl/jsonBag.js';

/**
 * @typedef {Object} Limits
 * @property {[number, number][]} sizes - The sizes the model makes well;
 *   empty: any size that is a multiple of `multiple`
 * @property {number} multiple - Width and height are multiples of this
 * @property {number} maxSide - Longest side when no sizes are listed
 * @property {number} maxSeconds - Longest clip; 0 for a still, or no limit
 * @property {number} fps - The model's own frame rate; 0: the timeline's
 * @property {{ step: number, offset: number, max: number }} frames - A clip
 *   has `offset + n × step` frames, at most `max` (0: no limit)
 */

/** Longest side asked for when a preset lists no sizes. */
const MAX_SIDE = 2048;

/** @type {(value: unknown, fallback: number, min: number, max: number) => number} */
const whole = (value, fallback, min, max) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;

/**
 * Read the `limits` of a preset header.
 * @param {any} raw
 * @returns {Limits} Every field present
 */
export function cleanLimits(raw) {
  const from = isPlainObject(raw) ? raw : {};
  const sizes = (Array.isArray(from.sizes) ? from.sizes : [])
    .filter((size) => Array.isArray(size) && size.length === 2 && size.every((n) => n >= 16))
    .slice(0, 40)
    .map(
      ([w, h]) =>
        /** @type {[number, number]} */ ([whole(w, 16, 16, 8192), whole(h, 16, 16, 8192)]),
    );
  const frames = isPlainObject(from.frames) ? from.frames : {};
  const seconds = typeof from.maxSeconds === 'number' && from.maxSeconds > 0 ? from.maxSeconds : 0;
  const rate = typeof from.fps === 'number' && from.fps > 0 ? Math.min(240, from.fps) : 0;
  return {
    ...{ sizes, multiple: whole(from.multiple, 8, 1, 256) },
    ...{ maxSide: whole(from.maxSide, MAX_SIDE, 64, 8192), maxSeconds: Math.min(600, seconds) },
    fps: rate,
    frames: {
      ...{ step: whole(frames.step, 1, 1, 1000), offset: whole(frames.offset, 0, 0, 1000) },
      max: whole(frames.max, 0, 0, 100000),
    },
  };
}

/**
 * The size to ask a generator for, for a timeline of a given shape: of the
 * preset's sizes the one whose proportions are nearest (then the one
 * nearest in area); without a list, the timeline's own size brought under
 * `maxSide` and onto the preset's multiple.
 * @param {Limits} limits
 * @param {number} width - Of the timeline
 * @param {number} height
 * @returns {{ width: number, height: number }}
 */
export function chooseSize(limits, width, height) {
  const w = width > 0 ? width : 1280;
  const h = height > 0 ? height : 720;
  if (limits.sizes.length) {
    const shape = Math.log(w / h);
    const ranked = limits.sizes
      .map(([sw, sh]) => ({
        ...{ width: sw, height: sh, off: Math.abs(Math.log(sw / sh) - shape) },
        area: Math.abs(Math.log((sw * sh) / (w * h))),
      }))
      .sort((a, b) => (Math.abs(a.off - b.off) > 1e-9 ? a.off - b.off : a.area - b.area));
    return { width: ranked[0].width, height: ranked[0].height };
  }
  const scale = Math.min(1, limits.maxSide / Math.max(w, h));
  const fit = (/** @type {number} */ side) =>
    Math.max(limits.multiple, Math.floor((side * scale) / limits.multiple) * limits.multiple);
  return { width: fit(w), height: fit(h) };
}

/**
 * The frames to ask for, for a wished length: at the model's own frame
 * rate when the preset names one, never longer than the preset can make,
 * and a number of frames the model accepts — the smallest that covers the
 * wish (a clip is never left short by a rounding), and at least one step.
 * @param {Limits} limits
 * @param {number} seconds - The wish: the clip's length on the timeline
 * @param {number} fps - Of the timeline
 * @returns {{ frames: number, fps: number, seconds: number, shortened: boolean }}
 *   `seconds`: what will be made; `shortened`: it is less than the wish by
 *   more than a frame
 */
export function chooseFrames(limits, seconds, fps) {
  const rate = limits.fps > 0 ? limits.fps : fps > 0 ? fps : 30;
  const wish = seconds > 0 ? seconds : 1;
  const allowed = limits.maxSeconds > 0 ? Math.min(wish, limits.maxSeconds) : wish;
  const { step, offset, max } = limits.frames;
  const wanted = Math.round(allowed * rate + 1e-6);
  const least = offset > 0 ? offset + step : step;
  let frames = Math.max(least, offset + Math.ceil((wanted - offset) / step - 1e-9) * step);
  if (max > 0 && frames > max) frames = offset + Math.floor((max - offset) / step) * step;
  const made = frames / rate;
  return { frames, fps: rate, seconds: made, shortened: wish - made > 1 / rate + 1e-6 };
}
