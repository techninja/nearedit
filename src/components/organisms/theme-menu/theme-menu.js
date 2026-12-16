/**
 * Theme menu organism — the button in a bar that opens the ways the
 * editor can look: the list of themes (`<theme-list>`: following the
 * system, the built-in themes, the library's — trying one on the whole
 * page while one is on it, choosing one), and from there bringing a theme
 * in from a file (`<theme-import>`, then `<theme-trial>`). Escape leaves,
 * Tab stays inside, a file dropped on the menu or the page behind it is
 * looked at. There is one menu for the app
 * (`#utils/themeUi/menuState.js`): the command "Switch theme…" opens it in
 * whichever bar is on screen.
 * @module components/organisms/theme-menu
 */

import { html, define, store } from 'hybrids';
import AppState from '#store/AppState.js';
import { SYSTEM } from '#utils/theme/preference.js';
import { watchDrops } from '#utils/themeUi/dropEvents.js';
import { chosenName, menuModel } from '#utils/themeUi/entries.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { checkChosen } from '#utils/themeUi/library.js';
import { closeThemeMenu } from '#utils/themeUi/menu.js';
import * as on from '#utils/themeUi/menuEvents.js';
import * as focus from '#utils/themeUi/menuFocus.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { watch } from '#utils/ui/observable.js';
import { onSystemThemeChange, resolveTheme, systemLook } from '#utils/ui/theme.js';
import '#atoms/app-icon/index.js';
import '#molecules/theme-import/index.js';
import '#molecules/theme-list/index.js';
import '#molecules/theme-trial/index.js';

/** @typedef {import('#utils/themeUi/menuDom.js').ThemeMenuHost} ThemeMenuHost */

// Each in a template of its own: an element whose tag starts like a table's
// (`<th…`) must not be followed by expressions (`#utils/themeUi/swatch.js`).
const IMPORT = html`<theme-import></theme-import>`;
const TRIAL = html`<theme-trial></theme-trial>`;
const LIST = html`<theme-list ontheme-chosen="${on.close}"></theme-list>`;

/**
 * The list of themes, and under it the way to bring one in.
 * @param {ThemeMenuHost} host
 */
const listView = (host) => html`
  ${LIST}
  <div class="menu-sep" role="presentation"></div>
  <button type="button" class="menu-item theme-menu-import" onclick="${on.handleImport}">
    <app-icon name="import" size="sm"></app-icon>
    <span>Import a theme…</span>
    <small>Base16 or Design Tokens</small>
  </button>
  <p class="theme-menu-said" role="status">${host.menu.said}</p>
`;

/**
 * The open menu. While a file is on trial nothing lies over the page, so
 * that it can be used.
 * @param {ThemeMenuHost} host
 */
function panel(host) {
  const importing = host.menu.view === 'import';
  const trying = importing && host.file.step === 'try';
  return html`
    ${trying ? html`` : html`<div class="theme-menu-backdrop" onclick="${on.close}"></div>`}
    <section
      class="menu theme-menu-panel"
      role="dialog"
      aria-label="${importing ? 'Import a theme' : 'Theme'}"
      tabindex="-1"
    >
      ${importing ? (trying ? TRIAL : IMPORT) : listView(host)}
    </section>
  `;
}

/**
 * Look for the chosen theme once the page is up and take the files dropped
 * on the page while the menu is open; leave nothing tried on the page when
 * the bar goes away.
 * @param {ThemeMenuHost} host
 * @returns {() => void} disconnect
 */
function connectMenu(host) {
  checkChosen();
  const stop = watchDrops(host.ownerDocument);
  return () => {
    stop();
    closeThemeMenu();
  };
}

/** @type {import('hybrids').Component<ThemeMenuHost>} */
export default define({
  tag: 'theme-menu',
  shortcut: '',
  app: store(AppState),
  menu: watch(themeMenu),
  file: watch(themeImport),
  system: watch({ get: systemLook, subscribe: onSystemThemeChange }),
  opened: { value: ({ menu }) => menu.open, observe: focus.handleOpened },
  view: { value: ({ menu }) => menu.view, observe: focus.handleView },
  watching: { value: true, connect: connectMenu },
  render: {
    value: (host) => {
      const preference = store.ready(host.app) ? host.app.theme : SYSTEM;
      const { open, themes } = host.menu;
      const now = menuModel(themes, preference, host.system).system.now.name;
      const name = chosenName(themes, preference);
      const label = name ? `Theme: ${name}` : `Theme: follows the system (${now})`;
      const icon = resolveTheme(preference).scheme === 'dark' ? 'moon' : 'sun';
      return html`
        <div class="theme-menu" onkeydown="${on.handleKeydown}">
          <button
            type="button"
            class="icon-btn theme-menu-button"
            aria-haspopup="dialog"
            aria-expanded="${open ? 'true' : 'false'}"
            aria-label="${label}"
            title="${host.shortcut ? `${label} (${host.shortcut})` : label}"
            onclick="${on.handleToggle}"
          >
            <app-icon name="${icon}" size="sm"></app-icon>
          </button>
          ${open ? panel(host) : html``}
        </div>
      `;
    },
    shadow: false,
    observe: focus.keepFocus,
  },
});
