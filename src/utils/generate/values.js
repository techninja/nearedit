/**
 * Reading the values of a description out of whatever a document, a form
 * or a language model holds: each comes back in the type and range its
 * field asks for, or as the field's empty value. Isomorphic and pure.
 * @module utils/generate/values
 */

import { isPlainObject, isSafeKey } from '#utils/edl/jsonBag.js';
import { MAX_SEED } from './kinds.js';

/** @typedef {import('./kinds.js').FieldSpec} FieldSpec */

/** Control characters other than a line break and a tab, and marks that hide or reorder text. */
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g;
/** What a preset, a voice or an engine may be called. */
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** Settings one description may hold, and the longest text among them. */
const MAX_SETTINGS = 40;
const MAX_SETTING_TEXT = 500;

/**
 * Words a person wrote: line breaks stay, what cannot be seen goes.
 * @param {unknown} value
 * @param {number} max - Characters kept
 * @returns {string} '' for anything that is not text
 */
export function cleanWords(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n?/g, '\n').replace(UNSEEN, '').trim().slice(0, max).trim();
}

/**
 * @param {unknown} value
 * @param {number} max
 * @returns {string} The name when it is one; '' otherwise
 */
export function cleanId(value, max) {
  return typeof value === 'string' && value.length <= max && ID.test(value) ? value : '';
}

/**
 * @param {unknown} value - A number or a numeric string
 * @returns {number} A whole number from 0 to `MAX_SEED`; 0 for anything else
 */
export function cleanSeed(value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) return 0;
  return Math.min(MAX_SEED, Math.max(0, Math.round(number)));
}

/**
 * The values of a preset's knobs as a description keeps them: a flat bag of
 * numbers, short texts and switches by name. What a knob means is the
 * preset's business; here it is only kept small and safe.
 * @param {unknown} raw
 * @returns {Record<string, number|string|boolean>} In the order of the names
 */
export function cleanSettings(raw) {
  /** @type {Record<string, number|string|boolean>} */
  const out = {};
  if (!isPlainObject(raw)) return out;
  const names = Object.keys(/** @type {object} */ (raw))
    .filter(isSafeKey)
    .sort();
  for (const name of names.slice(0, MAX_SETTINGS)) {
    const value = /** @type {Record<string, unknown>} */ (raw)[name];
    if (typeof value === 'boolean') out[name] = value;
    else if (typeof value === 'number' && Number.isFinite(value)) out[name] = value + 0;
    else if (typeof value === 'string') out[name] = cleanWords(value, MAX_SETTING_TEXT);
  }
  return out;
}

/**
 * One field of a description, read.
 * @param {FieldSpec} field
 * @param {unknown} value
 * @returns {any}
 */
export function cleanField(field, value) {
  switch (field.type) {
    case 'text':
      return cleanWords(value, field.max ?? 4000);
    case 'id':
      return cleanId(value, field.max ?? 64);
    case 'seed':
      return cleanSeed(value);
    case 'bag':
      return cleanSettings(value);
    case 'path':
      return typeof value === 'string' && !value.includes('\0') && value.length <= field.max
        ? value
        : '';
    default: {
      const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      const usable = typeof number === 'number' && Number.isFinite(number);
      const within = Math.min(field.max ?? Infinity, Math.max(field.min ?? -Infinity, number));
      return usable ? within : (field.default ?? 0);
    }
  }
}

/**
 * Whether a field can take a value somebody wants to write into it. What it
 * cannot take leaves the field as it is, instead of emptying it.
 * @param {FieldSpec} field
 * @param {unknown} value
 * @returns {boolean}
 */
export function fieldTakes(field, value) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (field.type === 'seed' || field.type === 'number') return Number.isFinite(number);
  if (field.type === 'path') return value === null || typeof value === 'string';
  if (field.type === 'id') return value === '' || cleanId(value, field.max ?? 64) !== '';
  return field.type === 'bag' ? isPlainObject(value) : typeof value === 'string';
}
