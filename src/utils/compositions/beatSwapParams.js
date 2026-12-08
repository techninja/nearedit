/**
 * Beat-swap param resolution and validation. Isomorphic, pure data.
 * @module utils/compositions/beatSwapParams
 */

import { BEAT_SWAP_FIELDS } from './beatSwapFields.js';

/**
 * The default params object — every key at its default value.
 * @type {Record<string, string|number|boolean>}
 */
export const BEAT_SWAP_DEFAULTS = Object.fromEntries(
  BEAT_SWAP_FIELDS.map((f) => [f.key, f.default]),
);

/**
 * Merge stored params with defaults, dropping unknown keys.
 * @param {Record<string, any>} [stored]
 * @returns {Record<string, string|number|boolean>}
 */
export function resolveBeatSwapParams(stored) {
  const out = { ...BEAT_SWAP_DEFAULTS };
  if (!stored || typeof stored !== 'object') return out;
  for (const field of BEAT_SWAP_FIELDS) {
    if (Object.hasOwn(stored, field.key)) out[field.key] = stored[field.key];
  }
  return out;
}

/**
 * Validate stored params against the schema. Returns a map of
 * `key → error string` for every field that fails; empty = valid.
 * @param {Record<string, any>} [params]
 * @returns {Record<string, string>}
 */
export function validateBeatSwapParams(params) {
  const resolved = resolveBeatSwapParams(params);
  /** @type {Record<string, string>} */
  const errors = {};
  for (const field of BEAT_SWAP_FIELDS) {
    const v = resolved[field.key];
    if (field.type === 'range') {
      if (!Number.isFinite(Number(v))) {
        errors[field.key] = 'must be a number';
        continue;
      }
      const n = Number(v);
      if (field.min !== undefined && n < field.min) errors[field.key] = `minimum ${field.min}`;
      else if (field.max !== undefined && n > field.max) errors[field.key] = `maximum ${field.max}`;
    } else if (field.type === 'select') {
      const valid = field.options.map((o) => o.value);
      if (!valid.includes(String(v))) errors[field.key] = `must be one of: ${valid.join(', ')}`;
    } else if (field.type === 'toggle') {
      if (typeof v !== 'boolean') errors[field.key] = 'must be true or false';
    }
  }
  return errors;
}
