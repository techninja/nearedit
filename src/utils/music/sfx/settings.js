/**
 * What can be turned on a sound effect, and reading what somebody set: a
 * few numbers and the key it is tuned to. Each effect honours the settings
 * that mean something for it (`SFX[n].settings` names them) and gives each
 * its own range and default where the shared one does not fit.
 * Isomorphic and pure.
 * @module utils/music/sfx/settings
 */

import { numberIn, oneOf, own, record } from '#utils/web/coerce.js';
import { pow2 } from '#utils/music/engine/math.js';
import { KEY_NAMES, pitchClass } from '#utils/music/theory/names.js';
import { SCALES, scaleSteps } from '#utils/music/theory/scales.js';

/**
 * @typedef {Object} SfxSettings
 * @property {number} length - Seconds: how long the effect takes to do what it does
 * @property {number} pitch - Semitones up or down
 * @property {number} brightness - 0 (dark) … 1 (bright)
 * @property {string} key - The key note pitched effects are tuned to
 * @property {string} scale - A name in `SCALES`: major or minor decides the chords
 */

/** @typedef {import('#utils/compose/params.js').ParamSpec} ParamSpec */

/**
 * The settings every effect may have, as parameter specs — the shape the
 * synth's own parameters have, so a form can draw them.
 * @type {Readonly<Record<keyof SfxSettings, ParamSpec>>}
 */
export const SFX_SETTINGS = Object.freeze({
  length: {
    type: 'number',
    default: 1,
    min: 0.05,
    max: 12,
    step: 0.01,
    unit: 's',
    label: 'Length',
  },
  pitch: { type: 'number', default: 0, min: -24, max: 24, step: 1, unit: 'st', label: 'Pitch' },
  brightness: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.01, label: 'Brightness' },
  key: { type: 'select', default: 'C', options: [...KEY_NAMES], label: 'Key' },
  scale: { type: 'select', default: 'major', options: Object.keys(SCALES), label: 'Scale' },
});

/**
 * The spec of the settings one effect honours: the shared ones, each with
 * the range and default the effect gives it.
 * @param {Partial<Record<keyof SfxSettings, Partial<ParamSpec>>>} own - What the effect honours
 * @returns {Readonly<Record<string, ParamSpec>>}
 */
export function settingsOf(own) {
  /** @type {Record<string, ParamSpec>} */
  const out = {};
  for (const [name, more] of Object.entries(own)) {
    out[name] = Object.freeze({ ...SFX_SETTINGS[name], ...more });
  }
  return Object.freeze(out);
}

/**
 * Read settings against an effect's spec. Never throws: anything unusable
 * is the default, numbers are kept inside their range, and a setting the
 * effect does not honour takes the shared default.
 * @param {any} given
 * @param {Readonly<Record<string, ParamSpec>>} spec - `settingsOf(…)`
 * @returns {SfxSettings}
 */
export function readSettings(given, spec) {
  const from = record(given);
  /** @type {Record<string, any>} */
  const out = {};
  for (const [name, shared] of Object.entries(SFX_SETTINGS)) {
    const one = Object.hasOwn(spec, name) ? spec[name] : shared;
    const value = Object.hasOwn(spec, name) ? own(from, name) : undefined;
    out[name] =
      one.type === 'number'
        ? numberIn(value, one.default, one.min, one.max)
        : oneOf(value, one.options, one.default);
  }
  return /** @type {SfxSettings} */ (out);
}

/**
 * @param {SfxSettings} settings
 * @param {number} octave - Octave of the note (C4 = 60)
 * @returns {number} The key note in that octave, moved by the pitch setting
 */
export function rootOf(settings, octave) {
  return (octave + 1) * 12 + Math.max(0, pitchClass(settings.key)) + Math.round(settings.pitch);
}

/**
 * @param {SfxSettings} settings
 * @returns {{ third: number, fifth: number, pentatonic: number[] }} Semitones
 *   above the key note: the scale's third and fifth, and the five notes a
 *   run can use without a wrong one
 */
export function colourOf(settings) {
  const steps = scaleSteps(settings.scale);
  const third = steps.includes(4) ? 4 : 3;
  const fifth = steps.includes(7) ? 7 : 6;
  return { third, fifth, pentatonic: third === 4 ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10] };
}

/**
 * @param {SfxSettings} settings
 * @param {number} [octaves=2] - How far the whole range of the setting moves a filter
 * @returns {number} What a cutoff is multiplied by: 1 at brightness 0.5
 */
export function brighter(settings, octaves = 2) {
  return pow2((settings.brightness - 0.5) * octaves);
}

/**
 * @param {SfxSettings} settings
 * @returns {number} What a frequency is multiplied by to follow the pitch setting
 */
export function shifted(settings) {
  return pow2(settings.pitch / 12);
}
