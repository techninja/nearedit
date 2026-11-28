/**
 * The picture search of the media bin, as state and the calls that change
 * it: the providers (read from the server once), the choices of a search,
 * the answer that shows, and what a provider said when it asked to slow
 * down. Nothing is sent anywhere until a search is run — and then only to
 * the provider that was chosen. Contract: docs/app-spec/STOCK.md § Server.
 * @module utils/stockUi/finder
 */

import { api, query } from '#utils/api/http.js';
import { getDoc } from '#utils/editor/session.js';
import { createObservable } from '#utils/ui/observable.js';
import { readStored, writeStored } from '#utils/ui/storage.js';
import { EMPTY_FINDER, itemKey, searchQuery } from './finderModel.js';

/** @typedef {import('./finderModel.js').FinderState} FinderState */

const STORE_KEY = 'nearedit_stock';

/** @type {import('#utils/ui/observable.js').Observable<FinderState>} */
export const finderState = createObservable({
  ...EMPTY_FINDER,
  provider: String(readStored(STORE_KEY).provider || ''),
});

/** Counts searches: an answer that is not the latest one's is dropped. */
let serial = 0;
/** @type {ReturnType<typeof setInterval>|null} Ticks while a provider asks to wait */
let clock = null;

/** Stop the countdown clock. */
function stopClock() {
  if (clock) clearInterval(clock);
  clock = null;
}

/**
 * Count down to the latest moment anything waits for (a search, a pick).
 * @param {number} until - ms
 */
export function countDownTo(until) {
  finderState.set({ now: Date.now() });
  if (clock || !(until > Date.now())) return;
  clock = setInterval(() => {
    const state = finderState.get();
    const waits = [state.retryAt, ...Object.values(state.picks).map((pick) => pick.retryAt || 0)];
    finderState.set({ now: Date.now() });
    if (Math.max(...waits) <= Date.now()) stopClock();
  }, 1000);
}

/**
 * Read which providers can be asked. Once; again after a failure.
 * @param {boolean} [again] - Ask even when the list is there
 * @returns {Promise<void>}
 */
export async function loadProviders(again = false) {
  const { listing } = finderState.get();
  if (listing === 'loading' || (listing === 'ready' && !again)) return;
  finderState.set({ listing: 'loading', listError: '' });
  try {
    const { providers } = await api('/stock/providers');
    finderState.set({ listing: 'ready', providers: Array.isArray(providers) ? providers : [] });
  } catch (err) {
    finderState.set({ listing: 'failed', listError: err.message });
  }
}

/**
 * Change a choice of the search: the provider, the words, the shape, a
 * licence switch. The results that show stay until the next search.
 * @param {Partial<Pick<FinderState, 'provider'|'query'|'shape'|'shareAlike'|'nonCommercial'|
 *   'selected'>>} patch
 */
export function setFinder(patch) {
  finderState.set(patch);
  if (typeof patch.provider !== 'string') return;
  writeStored(STORE_KEY, { ...readStored(STORE_KEY), provider: patch.provider });
  // What one provider said — slow down, a failure — is not said of the next one.
  const { status, asked } = finderState.get();
  if (status === 'limited' || status === 'failed')
    finderState.set({ status: asked ? 'done' : 'idle', error: '', detail: '', retryAt: 0 });
}

/**
 * Search with the choices as they stand.
 * @param {number} [page] - 1 for a new search
 * @returns {Promise<boolean>} false when there was nothing to ask, or nobody to ask
 */
export async function runSearch(page = 1) {
  const asked = searchQuery(finderState.get(), getDoc()?.resolution, page);
  if (!asked) return false;
  const mine = ++serial;
  finderState.set({ status: 'searching', error: '', detail: '', retryAt: 0 });
  try {
    const found = await api(`/stock/search${query(asked)}`);
    if (mine !== serial) return true;
    const items = Array.isArray(found.items) ? found.items : [];
    finderState.set({
      ...{ status: 'done', asked, items, selected: items[0] ? itemKey(items[0]) : '' },
      ...{ page: found.page || asked.page, pages: found.pages || 0 },
      ...{ total: found.total || 0, hidden: found.hidden || 0 },
    });
  } catch (err) {
    if (mine !== serial) return true;
    const wait = Number(err.body?.retryAfter) || 0;
    const limited = err.status === 429;
    const retryAt = limited && wait > 0 ? Date.now() + wait * 1000 : 0;
    finderState.set({
      ...{ status: limited ? 'limited' : 'failed', error: err.message },
      ...{ detail: err.body?.detail || '', retryAt },
    });
    if (retryAt) countDownTo(retryAt);
  }
  return true;
}

/** Show the search in the media bin, with the keyboard in its box. */
export function openFinder() {
  finderState.set((state) => ({ open: true, focus: state.focus + 1 }));
  loadProviders();
}

/** Back to the project's files. */
export function closeFinder() {
  finderState.set({ open: false });
}

/** Forget everything (tests, leaving a project). */
export function resetFinder() {
  serial++;
  stopClock();
  finderState.set({ ...EMPTY_FINDER });
}
