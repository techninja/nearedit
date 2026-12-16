/**
 * What the picture search does when its parts speak up (`<stock-panel>`):
 * the form changes a choice or asks to search, a tile is chosen or picked,
 * the pager turns a page. Also which results are in the project already.
 * @module utils/stockUi/panelEvents
 */

import { finderState, loadProviders, runSearch, setFinder } from './finder.js';
import { itemKey } from './finderModel.js';
import { pickItem } from './pick.js';

/**
 * @typedef {Object} StockPanelHost
 * @property {import('./finderModel.js').FinderState} state
 * @property {import('#store/TimelineState.js').TimelineStateShape} timeline
 * @property {number} library - Counts changes of the media list
 */

/** @typedef {StockPanelHost & HTMLElement} Host */

/** Choices that narrow or widen the search that shows, without asking anybody new. */
const SAME_SEARCH = ['shape', 'shareAlike', 'nonCommercial'];

/**
 * `stock-change`: a choice of the form. The shape and the licence switches
 * ask the same provider the same words again, so the results follow at
 * once; new words, or another provider, wait for "Search" — nothing is
 * sent anywhere a person did not ask it to go.
 * @param {Host} host
 * @param {CustomEvent} event
 */
export function handleChange(host, event) {
  setFinder(event.detail);
  const { asked, query } = finderState.get();
  const again = Object.keys(event.detail).some((name) => SAME_SEARCH.includes(name));
  // A search still under way is overtaken: only the latest answer is kept.
  if (again && asked && query.trim() === asked.q) runSearch(1).then(() => revealAnswer(host));
}

/** Less of the results than this in view, and an answer is scrolled to: pixels. */
const ROOM = 160;

/**
 * Bring an answer into view. In a short panel the form fills what there
 * is: the pictures that were asked for come to the top, the form stays a
 * scroll away.
 * @param {Host} host
 * @param {boolean} [always] - Also when enough of the answer shows (a new page)
 */
function revealAnswer(host, always = false) {
  // Two frames: one for the answer to render, one for it to be laid out.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const body = /** @type {HTMLElement|null} */ (host.querySelector('.stock-panel-body'));
      const found = /** @type {HTMLElement|null} */ (host.querySelector('.stock-panel-found'));
      if (!body || !found) return;
      const top = found.offsetTop - body.offsetTop;
      if (always || body.clientHeight - (top - body.scrollTop) < ROOM) body.scrollTop = top;
    }),
  );
}

/** `stock-search`: go. @param {Host} host */
export async function handleSearch(host) {
  if (await runSearch(1)) revealAnswer(host);
}

/** @param {Host} _host @param {CustomEvent} event - `stock-choose` */
export function handleChoose(_host, event) {
  if (finderState.get().selected !== event.detail.key) setFinder({ selected: event.detail.key });
}

/** @param {Host} _host @param {CustomEvent} event - `stock-pick` */
export function handlePick(_host, event) {
  const item = finderState.get().items.find((found) => itemKey(found) === event.detail.key);
  if (item) void pickItem(item);
}

/**
 * The pager, and "try again": the same search, that page.
 * @param {Host} host
 * @param {Event} event - From a button with `data-page`
 */
export async function handlePage(host, event) {
  const page = Number(/** @type {HTMLElement} */ (event.currentTarget).dataset.page) || 1;
  if (await runSearch(page)) revealAnswer(host, true);
}

/** The providers list could not be read: ask again. */
export function handleProviders() {
  loadProviders(true);
}

/**
 * The results whose file is in the project already.
 * @param {{ source?: { provider?: string, id?: string } }[]} library - The media list
 * @returns {string[]} Item keys
 */
export function presentKeys(library) {
  return library
    .filter((item) => item.source?.provider && item.source.id)
    .map((item) => itemKey(/** @type {any} */ (item.source)));
}
