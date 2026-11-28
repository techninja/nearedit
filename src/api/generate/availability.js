/**
 * Whether a generator is there — asked, and believed for a few seconds, so
 * that one request does not ask the same generator three times.
 * @module api/generate/availability
 */

import { BACKENDS } from './backends/index.js';

/** @typedef {import('./backends/types.js').Availability} Availability */

/** How long an answer about a generator is believed, milliseconds. */
const BELIEVED_MS = 5000;
/** @type {Map<string, { at: number, state: Promise<Availability> }>} */
const asked = new Map();

/**
 * Whether a generator is there, asked at most every few seconds.
 * @param {string} id
 * @param {boolean} [fresh] - Ask again now
 * @returns {Promise<Availability>}
 */
export function availability(id, fresh = false) {
  const known = asked.get(id);
  if (!fresh && known && Date.now() - known.at < BELIEVED_MS) return known.state;
  const state = BACKENDS[id].available({ fresh });
  asked.set(id, { at: Date.now(), state });
  return state;
}
