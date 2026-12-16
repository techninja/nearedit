/**
 * The knobs of a preset — the further inputs of its workflow a person may
 * turn — as the parameter specs an inspector is generated from (the same
 * shape as an effect's `params`), and their values for one request.
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § Presets.
 * @module utils/generate/knobs
 */

import { coerceParam, resolveParams } from '#utils/compose/params.js';
import { isPlainObject } from '#utils/edl/jsonBag.js';
import { cleanWords } from './values.js';

/** @typedef {import('#utils/compose/params.js').ParamSpec} ParamSpec */
/** @typedef {[string, string]} Target */
/**
 * A knob in a preset header: a parameter spec, and where its value goes.
 * @typedef {ParamSpec & { input?: Target|Target[] }} Knob
 */

/** The kinds of control a knob can be. */
export const KNOB_TYPES = Object.freeze(['number', 'select', 'text', 'boolean']);

/** @param {unknown} value @returns {number|undefined} */
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** @param {unknown} value @returns {boolean} */
const isPair = (value) =>
  Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'string');

/**
 * Read one knob of a header.
 * @param {any} raw - `{ input, type, default, label, min, max, step, options, unit }`
 * @param {string} name - Its name in the header: the label when it has none
 * @returns {Knob|null} null without a usable type and default
 */
export function cleanKnob(raw, name) {
  if (!isPlainObject(raw) || !KNOB_TYPES.includes(raw.type)) return null;
  const { type } = raw;
  const options = (Array.isArray(raw.options) ? raw.options : [])
    .filter((option) => typeof option === 'string' && option !== '')
    .slice(0, 200);
  if (type === 'select' && !options.length) return null;
  const fits =
    (type === 'number' && number(raw.default) !== undefined) ||
    (type === 'boolean' && typeof raw.default === 'boolean') ||
    (type === 'text' && typeof raw.default === 'string') ||
    (type === 'select' && options.includes(raw.default));
  if (!fits) return null;
  /** @type {Knob} */
  const knob = { type, default: raw.default, label: cleanWords(raw.label, 60) || name };
  if (type === 'number') {
    for (const key of /** @type {const} */ (['min', 'max', 'step'])) {
      const value = number(raw[key]);
      if (value !== undefined) knob[key] = value;
    }
    const unit = cleanWords(raw.unit, 8);
    if (unit) knob.unit = unit;
  }
  if (type === 'select') knob.options = options;
  const several = Array.isArray(raw.input) && raw.input.length > 0 && raw.input.every(isPair);
  if (isPair(raw.input) || several) knob.input = raw.input;
  return knob;
}

/**
 * The knobs of a preset as a parameter schema: what `paramControls` of the
 * inspector takes, with the values of a clip's `generate.settings`.
 * @param {{ knobs?: Record<string, Knob> } | null | undefined} preset
 * @returns {Record<string, ParamSpec>} Without the places the values go to
 */
export function presetKnobs(preset) {
  /** @type {Record<string, ParamSpec>} */
  const schema = {};
  for (const [name, knob] of Object.entries(preset?.knobs || {})) {
    const spec = { ...knob };
    delete spec.input;
    schema[name] = spec;
  }
  return schema;
}

/**
 * Every knob of a preset with its value: the stored setting where it can
 * be used — of the right type, numbers inside their limits — and the
 * knob's default otherwise.
 * @param {{ knobs?: Record<string, Knob> } | null | undefined} preset
 * @param {Record<string, any>|undefined} settings - A clip's `generate.settings`
 * @returns {Record<string, any>}
 */
export function resolveKnobs(preset, settings) {
  return resolveParams(presetKnobs(preset), settings);
}

/**
 * One setting as its knob takes it, for an inspector that writes it back.
 * @param {Knob} knob
 * @param {unknown} value
 * @returns {any}
 */
export function knobValue(knob, value) {
  return coerceParam(knob, value);
}
