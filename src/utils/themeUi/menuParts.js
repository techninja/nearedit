/**
 * The theme menu's list view, as template functions: the entry that
 * follows the system, the built-in themes, the library's — or what the
 * library is doing — and the way to bring a theme in from a file. A row
 * itself is in `menuRows.js`.
 * @module utils/themeUi/menuParts
 */

import { html } from 'hybrids';
import { loadThemes } from './library.js';
import * as on from './menuEvents.js';
import { option, themeRow } from './menuRows.js';
import * as trying from './menuTrying.js';
import '#atoms/app-icon/index.js';

/** @typedef {import('./menuDom.js').ThemeMenuHost} ThemeMenuHost */
/** @typedef {import('./entries.js').MenuModel} MenuModel */

/**
 * What the library is doing, or what it holds.
 * @param {ThemeMenuHost} host
 * @param {MenuModel} model
 * @param {string} stop
 */
function library(host, model, stop) {
  const { list, error, themes } = host.menu;
  if (list === 'failed')
    return html`<p class="theme-menu-note" role="alert">
      The library could not be read: ${error}.
      <button type="button" class="theme-menu-retry" onclick="${loadThemes}">Try again</button>
    </p>`;
  if (!themes.length)
    return html`<p class="theme-menu-note"><span class="spinner"></span> Reading the library…</p>`;
  if (!model.library.length) return html``;
  return html`
    <div class="theme-menu-heading" role="presentation">Your library</div>
    ${model.library.map((row) => themeRow(host, row, stop))}
  `;
}

/**
 * The list view: every way the page can look.
 * @param {ThemeMenuHost} host
 * @param {MenuModel} model
 * @returns {import('hybrids').UpdateFunctionWithMethods<ThemeMenuHost>}
 */
export function listView(host, model) {
  const { system } = model;
  const known = [system, ...model.builtin, ...model.library].map((row) => row.id);
  const wanted = host.menu.active || model.chosen;
  const stop = known.includes(wanted) ? wanted : system.id;
  const follows = html`
    <span class="theme-menu-name">Follow the system</span>
    <span class="theme-menu-scheme">${system.now.name} now</span>
  `;
  const state = { checked: system.checked, stop: stop === system.id };
  const about = `Daylight when the system is light, Studio when it is dark, High contrast when it asks for more contrast`;
  return html`
    <div
      class="theme-menu-list"
      role="radiogroup"
      aria-label="Theme"
      onfocusin="${trying.handleFocusIn}"
      onfocusout="${trying.handleFocusOut}"
      onpointermove="${trying.handlePointerMove}"
      onpointerleave="${trying.handlePointerLeave}"
    >
      <div class="theme-menu-row" data-entry="${system.id}">
        ${option({ ...state, about }, system.now, follows)}
        <span class="theme-menu-actions"></span>
      </div>
      <div class="menu-sep" role="presentation"></div>
      ${model.builtin.map((row) => themeRow(host, row, stop))} ${library(host, model, stop)}
    </div>
    <div class="menu-sep" role="presentation"></div>
    <button type="button" class="menu-item theme-menu-import" onclick="${on.handleImport}">
      <app-icon name="import" size="sm"></app-icon>
      <span>Import a theme…</span>
      <small>Base16 or Design Tokens</small>
    </button>
    <p class="theme-menu-said" role="status">${host.menu.said}</p>
  `;
}
