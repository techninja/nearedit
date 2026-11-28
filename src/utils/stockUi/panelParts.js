/**
 * An answer of the picture search (`<stock-panel>`) as templates: how much
 * was found, the grid, what a page left out and why, the pager, and the
 * provider's own note and link beside its results — which the rules of
 * some providers require.
 * @module utils/stockUi/panelParts
 */

import { html } from 'hybrids';
import { foundLine, hiddenLine } from './finderModel.js';
import * as on from './panelEvents.js';

/** @typedef {import('./finderModel.js').FinderState} FinderState */
/** @typedef {import('./providers.js').ProviderInfo} ProviderInfo */
/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */

/** @param {string} url @returns {string} `openverse.org` */
const hostOf = (url) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : url);

/**
 * A provider's note with the link to its site — what its rules want shown
 * beside its results.
 * @param {ProviderInfo|undefined} provider
 * @returns {Template}
 */
export function providerNote(provider) {
  if (!provider?.note && !provider?.home) return html``;
  return html`<p class="stock-panel-note">
    ${provider.note}
    ${provider.home
      ? html`<a href="${provider.home}" target="_blank" rel="noopener noreferrer"
          >${hostOf(provider.home)}</a
        >`
      : html``}
  </p>`;
}

/**
 * The pager under a page of results.
 * @param {FinderState} state
 * @returns {Template}
 */
function pager({ page, pages, status }) {
  if (pages < 2) return html``;
  const busy = status === 'searching';
  const turn = (
    /** @type {number} */ to,
    /** @type {string} */ label,
    /** @type {string} */ icon,
  ) =>
    html`<button
      type="button"
      class="icon-btn"
      data-page="${to}"
      title="${label}"
      aria-label="${label}"
      disabled="${busy || to < 1 || to > pages}"
      onclick="${on.handlePage}"
    >
      <app-icon name="${icon}" size="sm"></app-icon>
    </button>`;
  return html`<nav class="stock-panel-pager" aria-label="Pages of results">
    ${turn(page - 1, 'Previous page', 'chevron-left')}
    <span>Page ${page} of ${pages.toLocaleString('en')}</span>
    ${turn(page + 1, 'Next page', 'chevron')}
  </nav>`;
}

/**
 * An answer: the grid, what was left out, the pager, the provider's note.
 * @param {FinderState} state
 * @param {{ present: string[], ratio: string }} with_ - What the grid needs besides
 * @returns {Template}
 */
export function answer(state, with_) {
  const provider = state.providers.find((one) => one.id === state.asked?.provider);
  const hidden = hiddenLine(state.hidden, state.asked);
  const widen = !state.shareAlike || !state.nonCommercial;
  return html`
    <p class="stock-panel-found" role="status">
      <strong>${provider?.name || state.asked?.provider}</strong> ·
      ${state.items.length || state.pages > 1 ? foundLine(state) : 'nothing found'}
    </p>
    ${state.items.length
      ? html`<stock-results
          items="${state.items}"
          chosen="${state.selected}"
          picks="${state.picks}"
          present="${with_.present}"
          ratio="${with_.ratio}"
        ></stock-results>`
      : html`<div class="empty-state stock-panel-none">
          ${state.hidden
            ? 'Nothing on this page can be offered.'
            : `Nothing found for “${state.asked?.q}”. Try other words, or another collection.`}
        </div>`}
    ${hidden
      ? html`<p class="stock-panel-hidden">
          ${hidden}
          ${widen ? ' The switches above bring in share-alike and non-commercial pictures.' : ''}
        </p>`
      : html``}
    ${pager(state)} ${providerNote(provider)}
  `;
}
