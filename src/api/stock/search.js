/**
 * A search as the route takes it: what the request must look like, and a
 * short memory of what providers answered — paging back and forth, or
 * typing the same words again, asks nobody twice.
 * Contract: docs/app-spec/STOCK.md § Server.
 * @module api/stock/search
 */

import { readOffer } from '#utils/stock/index.js';
import { StockError } from './errors.js';

export const ORIENTATIONS = Object.freeze(['wide', 'tall', 'square']);
/** Longest search text sent to a provider, characters (Openverse's limit). */
const LONGEST = 200;
const DEEPEST_PAGE = 500;
const KEEP_MS = 5 * 60_000;
const KEEP = 200;

/** @type {Map<string, { at: number, found: Promise<import('./providers/common.js').Found> }>} */
const remembered = new Map();

/**
 * Read the query of `GET /stock/search`.
 * @param {Record<string, any>} raw - `req.query`
 * @returns {import('./providers/common.js').Query}
 * @throws {StockError} 400 with what is wrong
 */
export function parseSearch(raw) {
  const q = typeof raw.q === 'string' ? raw.q.replace(/\s+/g, ' ').trim() : '';
  if (!q) throw new StockError(400, 'Say what to look for: q is empty.');
  if (q.length > LONGEST)
    throw new StockError(400, `Search words may be ${LONGEST} characters long at most.`);
  const page = raw.page === undefined || raw.page === '' ? 1 : Number(raw.page);
  if (!Number.isInteger(page) || page < 1 || page > DEEPEST_PAGE)
    throw new StockError(400, `page must be a whole number from 1 to ${DEEPEST_PAGE}.`);
  const orientation = typeof raw.orientation === 'string' ? raw.orientation : '';
  if (orientation && !ORIENTATIONS.includes(orientation))
    throw new StockError(400, `orientation must be one of: ${ORIENTATIONS.join(', ')}.`);
  const query = { q, page, orientation: /** @type {any} */ (orientation) };
  return { ...query, offer: readOffer(raw.licenses) };
}

/**
 * Search a provider, or recall what it answered a moment ago.
 * @param {import('./providers/common.js').Provider} provider
 * @param {import('./providers/common.js').Query} query
 * @param {import('./providers/common.js').Ctx} ctx
 * @returns {Promise<import('./providers/common.js').Found>}
 */
export function searchProvider(provider, query, ctx) {
  const { q, page, orientation, offer } = query;
  const key = JSON.stringify([provider.id, q.toLowerCase(), page, orientation, offer]);
  const known = remembered.get(key);
  if (known && Date.now() - known.at < KEEP_MS) return known.found;
  const found = provider.search(query, ctx);
  remembered.set(key, { at: Date.now(), found });
  // A search that failed is asked again next time.
  found.catch(() => remembered.get(key)?.found === found && remembered.delete(key));
  if (remembered.size > KEEP) remembered.delete(remembered.keys().next().value);
  return found;
}

/** Forget every remembered answer (tests). */
export const forgetSearches = () => remembered.clear();
