/**
 * Theme menu organism — the button in a bar that opens the list of ways
 * the editor can look: following the system (and which theme that is right
 * now), the built-in themes, and those of the library, each shown by its
 * own colours. Moving over a theme with the pointer or the arrow keys
 * tries it on the whole page; leaving puts the chosen one back; choosing
 * keeps it. From the list a theme can be brought in from a file
 * (`<theme-import>`), and a theme of the library downloaded or removed.
 * There is one menu for the app (`#utils/themeUi/menuState.js`): the
 * command "Switch theme…" opens it in whichever bar is on screen.
 * @module components/organisms/theme-menu
 */

import { html, define, store } from 'hybrids';
import AppState from '#store/AppState.js';
import { SYSTEM } from '#utils/theme/preference.js';
import * as drop from '#utils/themeUi/dropEvents.js';
import { chosenName, menuModel } from '#utils/themeUi/entries.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { checkChosen } from '#utils/themeUi/library.js';
import { closeThemeMenu } from '#utils/themeUi/menu.js';
import * as on from '#utils/themeUi/menuEvents.js';
import * as focus from '#utils/themeUi/menuFocus.js';
import { listView } from '#utils/themeUi/menuParts.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { watch } from '#utils/ui/observable.js';
import { onSystemThemeChange, resolveTheme, systemLook } from '#utils/ui/theme.js';
import '#atoms/app-icon/index.js';
import '#molecules/theme-import/index.js';

/** @typedef {import('#utils/themeUi/menuDom.js').ThemeMenuHost} ThemeMenuHost */

/**
 * The open menu: the list, or bringing a theme in from a file. While a
 * file is looked at nothing lies over the page, so that it can be used.
 * @param {ThemeMenuHost} host
 * @param {import('#utils/themeUi/entries.js').MenuModel} model
 */
function panel(host, model) {
  const importing = host.menu.view === 'import';
  const looking = importing && host.file.step === 'try';
  return html`
    ${looking ? html`` : html`<div class="theme-menu-backdrop" onclick="${on.close}"></div>`}
    <section
      class="menu theme-menu-panel"
      role="dialog"
      aria-label="${importing ? 'Import a theme' : 'Theme'}"
      tabindex="-1"
    >
      ${importing ? html`<theme-import></theme-import>` : listView(host, model)}
    </section>
  `;
}

/**
 * Look for the chosen theme once the page is up, and leave nothing tried
 * on the page when the bar goes away.
 * @returns {() => void} disconnect
 */
function connectMenu() {
  checkChosen();
  return () => closeThemeMenu();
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
  watching: { value: true, connect: connectMenu },
  render: {
    value: (host) => {
      const preference = store.ready(host.app) ? host.app.theme : SYSTEM;
      const { open, themes } = host.menu;
      const model = menuModel(themes, preference, host.system);
      const name = chosenName(themes, preference);
      const label = name
        ? `Theme: ${name}`
        : `Theme: follows the system (${model.system.now.name})`;
      const icon = resolveTheme(preference).scheme === 'dark' ? 'moon' : 'sun';
      return html`
        <div
          class="theme-menu"
          onkeydown="${on.handleKeydown}"
          ondragover="${drop.handleDragOver}"
          ondragleave="${drop.handleDragLeave}"
          ondrop="${drop.handleDrop}"
        >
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
          ${open ? panel(host, model) : html``}
        </div>
      `;
    },
    shadow: false,
    observe: focus.keepFocus,
  },
});
