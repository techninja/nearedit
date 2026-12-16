/**
 * Whether a generator is there — asked, and believed for a few seconds, so
 * that one request does not ask the same generator three times. What was
 * learned holds for the settings it was asked under.
 * @module api/generate/availability
 */

import { getConfig } from '../lib/config.js';
import { BACKENDS } from './backends/index.js';

/** @typedef {import('./backends/types.js').Availability} Availability */

/** How long an answer about a generator is believed, milliseconds. */
const BELIEVED_MS = 5000;
/** @type {Map<string, { at: number, under: string, state: Promise<Availability> }>} */
const asked = new Map();

/**
 * Whether a generator is there, asked at most every few seconds.
 * @param {string} id
 * @param {boolean} [fresh] - Ask again now
 * @returns {Promise<Availability>}
 */
export function availability(id, fresh = false) {
  const under = JSON.stringify(getConfig().generate);
  const known = asked.get(id);
  const believed = known && known.under === under && Date.now() - known.at < BELIEVED_MS;
  if (!fresh && believed) return known.state;
  const state = BACKENDS[id].available({ fresh });
  asked.set(id, { at: Date.now(), under, state });
  return state;
}
