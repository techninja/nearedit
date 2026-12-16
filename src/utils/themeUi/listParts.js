/**
 * The list of themes, as template functions: the entry that follows the
 * system, the built-in themes, the library's — or what the library is
 * doing. A row itself is in `listRows.js`.
 * @module utils/themeUi/listParts
 */

import { html } from 'hybrids';
import { loadThemes } from './library.js';
import * as on from './listEvents.js';
import { option, themeRow } from './listRows.js';
import * as trying from './listTrying.js';

/** @typedef {import('./menuDom.js').ThemeListHost} ThemeListHost */
/** @typedef {import('./entries.js').MenuModel} MenuModel */

const FOLLOWS =
  'Daylight when the system is light, Studio when it is dark, High contrast when it asks for more contrast';

/**
 * What the library is doing, or what it holds.
 * @param {ThemeListHost} host
 * @param {MenuModel} model
 * @param {string} stop
 */
function library(host, model, stop) {
  const { list, error, themes } = host.menu;
  if (list === 'failed')
    return html`<p class="theme-list-note" role="alert">
      The library could not be read: ${error}.
      <button type="button" class="theme-list-retry" onclick="${loadThemes}">Try again</button>
    </p>`;
  if (list === 'loading' && !themes.length)
    return html`<p class="theme-list-note"><span class="spinner"></span> Reading the library…</p>`;
  if (!model.library.length) return html``;
  return html`
    <div class="theme-list-heading" role="presentation">Your library</div>
    ${model.library.map((row) => themeRow(host, row, stop))}
  `;
}

/**
 * Every way the page can look, as one group of choices.
 * @param {ThemeListHost} host
 * @param {MenuModel} model
 * @returns {import('hybrids').UpdateFunctionWithMethods<ThemeListHost>}
 */
export function listView(host, model) {
  const { system } = model;
  const known = [system, ...model.builtin, ...model.library].map((row) => row.id);
  const wanted = host.menu.active || model.chosen;
  const stop = known.includes(wanted) ? wanted : system.id;
  const follows = html`
    <span class="theme-list-name">Follow the system</span>
    <span class="theme-list-scheme">${system.now.name} now</span>
  `;
  const state = { checked: system.checked, stop: stop === system.id, about: FOLLOWS };
  return html`
    <div
      class="theme-list"
      role="radiogroup"
      aria-label="Theme"
      onkeydown="${on.handleKeydown}"
      onfocusin="${trying.handleFocusIn}"
      onfocusout="${trying.handleFocusOut}"
      onpointermove="${trying.handlePointerMove}"
      onpointerleave="${trying.handlePointerLeave}"
    >
      <div class="theme-list-row" data-entry="${system.id}">
        ${option(state, system.now, follows)}
        <span class="theme-list-actions"></span>
      </div>
      <div class="menu-sep" role="presentation"></div>
      ${model.builtin.map((row) => themeRow(host, row, stop))} ${library(host, model, stop)}
    </div>
  `;
}
