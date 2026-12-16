/**
 * The frame of a sound effect's song: one bar that lasts as long as the
 * effect's body, so a note written in seconds lands where it is meant to,
 * and the ring-out after it as the song's tail. Also how an effect's parts
 * are written: a patch against the synth's own defaults, whatever the
 * preset under it holds. Isomorphic and pure.
 * @module utils/music/sfx/frame
 */

import { PRESETS } from '#utils/music/catalog/presets.js';
import { SYNTH_PARAMS } from '#utils/music/catalog/synthParams.js';

/** The preset an effect's parts are written over. */
const BASE = 'keys';
/** The shortest bar a song can have: two beats at 240 BPM. */
export const SHORTEST_BAR = 0.5;

/**
 * @typedef {Object} Frame
 * @property {number} bpm
 * @property {number} beatsPerBar
 * @property {number} bar - Seconds the one bar lasts
 * @property {(seconds: number) => number} beat - Seconds into the bar, as beats
 */

/**
 * The tempo and metre at which one bar lasts `body` seconds — or half a
 * second, for anything shorter.
 * @param {number} body - Seconds, at most 18
 * @returns {Frame}
 */
export function frameOf(body) {
  const bar = Math.max(SHORTEST_BAR, body);
  const beatsPerBar = bar <= 3 ? 2 : bar <= 6 ? 4 : bar <= 12 ? 8 : 12;
  const bpm = Math.round(((60 * beatsPerBar) / bar) * 1e4) / 1e4;
  return { bpm, beatsPerBar, bar, beat: (seconds) => (seconds * bpm) / 60 };
}

/**
 * A patch: every parameter the base preset sets is put back to the synth's
 * default unless the patch names it, so a patch reads against
 * `SYNTH_PARAMS` alone and does not change when the preset is retuned.
 * @param {Record<string, any>} values
 * @returns {Record<string, any>} The `params` of a part on the base preset
 */
export function patchOf(values) {
  /** @type {Record<string, any>} */
  const params = {};
  for (const name of Object.keys(PRESETS[BASE].params)) params[name] = SYNTH_PARAMS[name].default;
  return tidy({ ...params, ...values });
}

/**
 * Values as a person would set them: a cutoff in whole hertz, times in
 * tenths of a millisecond — a setting may put them anywhere in between.
 * @param {Record<string, any>} params
 * @returns {Record<string, any>}
 */
function tidy(params) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const [name, value] of Object.entries(params)) {
    const unit = typeof value === 'number' ? SYNTH_PARAMS[name]?.unit : '';
    if (unit === 'Hz') out[name] = Math.round(value);
    else out[name] = unit === 's' ? Math.round(value * 1e4) / 1e4 : value;
  }
  return out;
}

/**
 * One part of an effect.
 * @param {string} name - What the editor calls it
 * @param {Record<string, any>} patch - Against the synth's defaults
 * @param {number[][]} notes - `[beat, length, pitch, velocity]`
 * @param {Record<string, any>} [mix] - volume, pan, reverb, delay
 * @returns {Record<string, any>}
 */
export function partOf(name, patch, notes, mix = {}) {
  return { kind: 'synth', name, preset: BASE, params: patchOf(patch), bars: 1, notes, ...mix };
}

/**
 * One part of an effect played by a preset as it is, a few values changed.
 * @param {string} name
 * @param {string} preset - A name in `PRESETS`
 * @param {Record<string, any>} params - What differs from the preset
 * @param {number[][]} notes
 * @param {Record<string, any>} [mix]
 * @returns {Record<string, any>}
 */
export function presetPart(name, preset, params, notes, mix = {}) {
  return { kind: 'synth', name, preset, params: tidy(params), bars: 1, notes, ...mix };
}

/**
 * The song of an effect.
 * @param {Frame} frame
 * @param {import('./settings.js').SfxSettings} settings - For the song's key and scale
 * @param {number} tail - Seconds of ring-out after the bar
 * @param {Record<string, any>} master - The mix bus
 * @param {Record<string, any>[]} parts
 * @returns {Record<string, any>}
 */
export function songOf(frame, settings, tail, master, parts) {
  const { bpm, beatsPerBar } = frame;
  const { key, scale } = settings;
  return { bpm, beatsPerBar, bars: 1, key, scale, tail, master, parts };
}
