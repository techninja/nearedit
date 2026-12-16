/**
 * The rows of the list of themes, as template functions: a theme shown by
 * its own colours and its name, the mark of the chosen one, and the
 * buttons that download it or remove it from the library.
 * @module utils/themeUi/listRows
 */

import { html } from 'hybrids';
import { tokensUrl } from './api.js';
import { aboutTheme } from './entries.js';
import * as on from './listEvents.js';
import { swatch } from './swatch.js';
import '#atoms/app-icon/index.js';

/** @typedef {import('./menuDom.js').ThemeListHost} ThemeListHost */
/** @typedef {import('./entries.js').MenuRow} MenuRow */

const CHECK = html`<app-icon name="check" size="sm"></app-icon>`;

/**
 * The button of a row: the theme it chooses.
 * @param {{ checked: boolean, stop: boolean, about: string }} row - `stop`: the Tab key
 *   stops here
 * @param {import('./api.js').ThemeEntry} shown - The theme whose colours show
 * @param {any} words - Template: the name and what stands beside it
 */
export function option({ checked, stop, about }, shown, words) {
  return html`
    <button
      type="button"
      class="theme-list-option"
      role="radio"
      aria-checked="${checked ? 'true' : 'false'}"
      tabindex="${stop ? 0 : -1}"
      title="${about}"
      onclick="${on.handleChoose}"
    >
      <span class="theme-list-check">${checked ? CHECK : html``}</span>
      ${swatch(shown.swatches)} ${words}
    </button>
  `;
}

/**
 * @param {ThemeListHost} host
 * @param {MenuRow} row
 * @param {string} stop - The entry the Tab key stops on
 */
export function themeRow(host, row, stop) {
  const active = host.menu.active === row.id;
  const flawed = row.errors > 0;
  const words = html`
    <span class="theme-list-name">${row.name}</span>
    ${flawed
      ? html`<app-icon class="theme-list-flaw" name="alert" size="sm"></app-icon>
          <span class="sr-only">(its file has problems)</span>`
      : html``}
    <span class="theme-list-scheme">${row.scheme}</span>
  `;
  const state = { checked: row.checked, stop: stop === row.id };
  return html`
    <div class="theme-list-row" data-entry="${row.id}">
      ${option({ ...state, about: aboutTheme(row) }, row, words)}
      <span class="theme-list-actions">
        <a
          class="icon-btn theme-list-action"
          href="${tokensUrl(row.id)}"
          download="${`${row.id}.tokens.json`}"
          tabindex="${active ? 0 : -1}"
          aria-label="${`Download ${row.name} as a file`}"
          title="Download as a Design Tokens file"
        >
          <app-icon name="file-down" size="sm"></app-icon>
        </a>
        ${row.source === 'library'
          ? html`<button
              type="button"
              class="icon-btn theme-list-action theme-list-remove"
              tabindex="${active ? 0 : -1}"
              aria-label="${`Remove ${row.name} from the library`}"
              title="Remove from the library (Delete)"
              disabled="${host.menu.busy === row.id}"
              onclick="${on.handleRemove}"
            >
              <app-icon name="trash" size="sm"></app-icon>
            </button>`
          : html``}
      </span>
    </div>
  `.key(row.id);
}
