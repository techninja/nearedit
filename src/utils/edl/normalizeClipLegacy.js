/**
 * Legacy ken-burns migration helper for clip normalisation.
 * @module utils/edl/normalizeClipLegacy
 */

import { isObject } from './sanitize.js';

/**
 * v1 had no `kenBurns.enabled`: such a block is enabled when any of its
 * start/end pairs differ.
 * @param {Record<string, any>} kenBurns @param {any} raw
 * @returns {Record<string, any>}
 */
export function migrateKenBurns(kenBurns, raw) {
  const explicit = typeof raw?.enabled === 'boolean' || ['true', 'false'].includes(raw?.enabled);
  if (explicit || !isObject(raw)) return kenBurns;
  const animated = Object.keys(kenBurns).some(
    (key) => key.startsWith('start') && kenBurns[key] !== kenBurns[`end${key.slice(5)}`],
  );
  return animated === kenBurns.enabled ? kenBurns : { ...kenBurns, enabled: animated };
}
