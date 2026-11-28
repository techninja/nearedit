/**
 * The picture search as data: what the panel holds, the request a search
 * makes of it, and the plain lines it shows about an answer — how much was
 * found, what a page left out and why, how long a provider asks to wait.
 * Pure and isomorphic; the state itself lives in `finder.js`.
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

/** @param {number} count @param {string} one @returns {string} `1 picture`, `3 pictures` */
const counted = (count, one) => `${count.toLocaleString('en')} ${one}${count === 1 ? '' : 's'}`;

/**
 * How much a search found.
 * @param {Pick<FinderState, 'total'|'page'|'pages'|'items'>} found
 * @returns {string} `644 found · page 2 of 33`
 */
export function foundLine({ total, page, pages, items }) {
  const count = total > 0 ? `${total.toLocaleString('en')} found` : counted(items.length, 'picture');
  return pages > 1 ? `${count} · page ${page} of ${pages.toLocaleString('en')}` : count;
}

/**
 * What a page left out, and why. Providers that cannot search by licence
 * or by shape send whole pages; what does not fit is taken out here.
 * @param {number} hidden
 * @param {SearchQuery|null} asked
 * @returns {string} '' when nothing was hidden
 */
export function hiddenLine(hidden, asked) {
  if (!(hidden > 0)) return '';
  const licence = 'their licence does not allow use in an edited video';
  const why = asked?.orientation
    ? `they are not ${asked.orientation}, or ${licence}`
    : licence;
  return `${hidden} hidden on this page because ${why}.`;
}

/**
 * Seconds until a provider that limits may be asked again.
 * @param {number} retryAt - ms; 0 when it gave no time
 * @param {number} now - ms
 * @returns {number} 0 when the wait is over, or was never known
 */
export const waitSeconds = (retryAt, now) =>
  retryAt > now ? Math.ceil((retryAt - now) / 1000) : 0;

/**
 * What to say while a provider asks to slow down — a message with a time,
 * not an error.
 * @param {string} said - The server's words: `Openverse is limiting requests. Try again in 12 s.`
 * @param {number} retryAt
 * @param {number} now
 * @returns {string}
 */
export function limitedLine(said, retryAt, now) {
  const left = waitSeconds(retryAt, now);
  // The server's sentence names the wait as it was; the countdown says what is left of it.
  const what = said.replace(/\s*Try again in \d+ s\./, '').trim();
  if (left) return `${what} Try again in ${left} s.`;
  return retryAt ? `${what} You can try again now.` : said;
}
