/**
 * The search of found pictures as a form: the words, the provider (one
 * that cannot be asked says so in the list), the shape, and the two
 * licence switches — off until somebody switches them on, each saying what
 * that means — and the one honest line about what a search sends where.
 * Holds no state: it reports `stock-change` (a patch of the choices) and
 * `stock-search` (go), both bubbling.
 * @module components/molecules/stock-search
 */

import { define, dispatch, html } from 'hybrids';
import { SWITCHES } from '#utils/stockUi/licenseMarks.js';
import { currentProvider, providerChoices, sentLine } from '#utils/stockUi/providers.js';
import '#atoms/app-icon/app-icon.js';

/**
 * @typedef {Object} StockSearchHost
 * @property {import('#utils/stockUi/providers.js').ProviderInfo[]} providers
 * @property {string} provider - Id of the chosen provider
 * @property {string} query
 * @property {string} shape - The shape asked for: '', `wide`, `tall` or `square`
 * @property {{ id: string, label: string }[]} shapes - The shapes offered
 * @property {boolean} shareAlike
 * @property {boolean} nonCommercial
 * @property {boolean} busy - A search is under way
 * @property {number} grab - Counts requests to put the keyboard in the box
 */

/** @typedef {StockSearchHost & HTMLElement} Host */

/** @param {Host} host @param {Record<string, any>} detail */
const change = (host, detail) => dispatch(host, 'stock-change', { detail, bubbles: true });

/** @param {Host} host @param {Event} event */
function handleField(host, event) {
  const field = /** @type {HTMLInputElement} */ (event.target);
  change(host, { [field.name]: field.type === 'checkbox' ? field.checked : field.value });
}

/** @param {Host} host @param {Event} event */
function handleSubmit(host, event) {
  event.preventDefault();
  dispatch(host, 'stock-search', { bubbles: true });
}

/** Typing a search must not trigger the editor's shortcuts. @param {Host} _host @param {Event} event */
const keepKeysLocal = (_host, event) => event.stopPropagation();

/** The command asked for the box: the keyboard goes there. @param {Host} host */
function takeFocus(host) {
  if (host.grab < 1) return;
  // The tab that holds the panel may still be on its way in.
  requestAnimationFrame(() => {
    const box = /** @type {HTMLInputElement|null} */ (host.querySelector('input[type="search"]'));
    box?.focus();
    box?.select();
  });
}

/** @param {{ id: string, label: string }[]} choices @param {string} chosen */
const options = (choices, chosen) =>
  choices.map(
    ({ id, label }) => html`<option value="${id}" selected="${id === chosen}">${label}</option>`,
  );

/** @type {import('hybrids').Component<StockSearchHost>} */
export default define({
  tag: 'stock-search',
  providers: { value: [] },
  provider: '',
  query: '',
  shape: '',
  shapes: { value: [] },
  shareAlike: false,
  nonCommercial: false,
  busy: false,
  grab: { value: 0, observe: takeFocus },
  render: {
    value: (host) => {
      const asked = currentProvider(host.providers, host.provider);
      const ready = Boolean(asked?.available) && host.query.trim() !== '' && !host.busy;
      return html`
        <form
          class="stock-search"
          role="search"
          onsubmit="${handleSubmit}"
          onkeydown="${keepKeysLocal}"
        >
          <div class="stock-search-row">
            <label class="stock-search-box">
              <app-icon name="search" size="sm"></app-icon>
              <input
                type="search"
                class="field-input"
                name="query"
                placeholder="forest, city at night…"
                aria-label="Find pictures"
                maxlength="200"
                enterkeyhint="search"
                autocomplete="off"
                value="${host.query}"
                oninput="${handleField}"
              />
            </label>
            <button type="submit" class="btn btn-primary stock-search-go" disabled="${!ready}">
              ${host.busy ? html`<span class="spinner"></span>` : html``} Search
            </button>
          </div>
          <div class="stock-search-row">
            <select
              class="field-input"
              name="provider"
              aria-label="Search in"
              onchange="${handleField}"
            >
              ${options(providerChoices(host.providers), asked?.id || '')}
            </select>
            <select class="field-input" name="shape" aria-label="Shape" onchange="${handleField}">
              ${options(host.shapes, host.shape)}
            </select>
          </div>
          <div class="stock-search-row stock-search-licences" role="group" aria-label="Also show">
            ${Object.entries(SWITCHES).map(
              ([name, { label, means }]) => html`
                <label class="switch" title="${means}">
                  <input
                    type="checkbox"
                    name="${name}"
                    checked="${host[name]}"
                    onchange="${handleField}"
                  />
                  ${label}
                </label>
              `,
            )}
          </div>
          ${Object.entries(SWITCHES).map(([name, { label, means }]) =>
            host[name]
              ? html`<p class="stock-search-means"><strong>${label}.</strong> ${means}</p>`
              : html``,
          )}
          <p class="stock-search-sent">${sentLine(asked)}</p>
        </form>
      `;
    },
    shadow: false,
  },
});
