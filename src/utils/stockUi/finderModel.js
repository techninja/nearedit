/**
 * The picture search as data: what the panel holds, and the request a
 * search makes of it. Pure and isomorphic; the state itself lives in
 * `finder.js`, the lines the panel says about an answer in `finderLines.js`.
 * @module utils/stockUi/finderModel
 */

import { currentProvider } from './providers.js';
import { searchShape } from './shape.js';

/** @typedef {import('#utils/stock/item.js').FoundItem} FoundItem */

/**
 * @typedef {Object} PickState - Where the copying of one picture stands
 * @property {'fetching'|'done'|'failed'|'limited'} status
 * @property {string} message - A sentence for a status line
 * @property {number} [retryAt] - `limited`: when asking again makes sense, ms
 */

/**
 * @typedef {Object} FinderState
 * @property {boolean} open - The media bin shows the search instead of the files
 * @property {number} focus - Counts requests to put the keyboard in the search box
 * @property {'idle'|'loading'|'ready'|'failed'} listing - The providers list
 * @property {string} listError
 * @property {import('./providers.js').ProviderInfo[]} providers
 * @property {string} provider - The chosen provider's id; '' = the first that can be asked
 * @property {string} query - What the search box holds
 * @property {string} shape - `auto` until somebody chooses, then '' (any), `wide`, `tall`, `square`
 * @property {boolean} shareAlike
 * @property {boolean} nonCommercial
 * @property {'idle'|'searching'|'done'|'failed'|'limited'} status
 * @property {SearchQuery|null} asked - The search the results below answer
 * @property {FoundItem[]} items
 * @property {number} page
 * @property {number} pages
 * @property {number} total
 * @property {number} hidden
 * @property {string} error - Why a search failed, or what a provider that limits said
 * @property {string} detail
 * @property {number} retryAt - `limited`: when asking again makes sense, ms; 0 = not known
 * @property {number} now - The clock a countdown is read against, ms
 * @property {string} selected - Key of the result the detail line is about
 * @property {Record<string, PickState>} picks - By item key
 */

/**
 * @typedef {Object} SearchQuery - The query of `GET /stock/search`
 * @property {string} provider
 * @property {string} q
 * @property {number} page
 * @property {string} orientation - '' for any shape
 * @property {string} licenses - '', `sa`, `nc` or `sa,nc`
 */

/** @type {FinderState} */
export const EMPTY_FINDER = Object.freeze({
  ...{ open: false, focus: 0, listing: 'idle', listError: '', providers: [], provider: '' },
  ...{ query: '', shape: 'auto', shareAlike: false, nonCommercial: false },
  ...{ status: 'idle', asked: null, items: [], page: 1, pages: 0, total: 0, hidden: 0 },
  ...{ error: '', detail: '', retryAt: 0, now: 0, selected: '', picks: {} },
});

/** @param {{ provider: string, id: string }} item @returns {string} One key a found picture */
export const itemKey = (item) => `${item.provider}:${item.id}`;

/**
 * The request a search makes.
 * @param {FinderState} state
 * @param {string|undefined} resolution - The timeline's, for the shape it starts on
 * @param {number} [page]
 * @returns {SearchQuery|null} null when there is nothing to ask, or nobody to ask
 */
export function searchQuery(state, resolution, page = 1) {
  const provider = currentProvider(state.providers, state.provider);
  const q = state.query.replace(/\s+/g, ' ').trim();
  if (!provider?.available || !q) return null;
  const licenses = [state.shareAlike && 'sa', state.nonCommercial && 'nc'].filter(Boolean);
  return {
    ...{ provider: provider.id, q, page: Math.max(1, Math.round(page) || 1) },
    ...{ orientation: searchShape(state.shape, resolution), licenses: licenses.join(',') },
  };
}
