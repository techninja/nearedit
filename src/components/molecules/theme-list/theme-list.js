/**
 * Theme list molecule — every way the editor can look, as one group of
 * choices: following the system (and which theme that is right now), the
 * built-in themes, and those of the library, each shown by its own colours
 * (`<theme-swatch>`), the chosen one checked. The focus on a theme tries
 * it on the whole page at once — the arrow keys move it, and so does the
 * mouse; leaving the themes puts the chosen one back. Pressing a theme
 * chooses it, and a bubbling `theme-chosen` event (`detail: { id }`) says
 * so. Every theme can be downloaded as a file; a theme of the library can
 * be removed, after a confirm. State: `#utils/themeUi/menuState.js`.
 * @module components/molecules/theme-list
 */

import { define, store } from 'hybrids';
import AppState from '#store/AppState.js';
import { SYSTEM } from '#utils/theme/preference.js';
import { menuModel } from '#utils/themeUi/entries.js';
import { listView } from '#utils/themeUi/listParts.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { watch } from '#utils/ui/observable.js';
import { onSystemThemeChange, systemLook } from '#utils/ui/theme.js';

/** @typedef {import('#utils/themeUi/menuDom.js').ThemeListHost} ThemeListHost */

/** @type {import('hybrids').Component<ThemeListHost>} */
export default define({
  tag: 'theme-list',
  app: store(AppState),
  menu: watch(themeMenu),
  system: watch({ get: systemLook, subscribe: onSystemThemeChange }),
  render: {
    value: (host) => {
      const preference = store.ready(host.app) ? host.app.theme : SYSTEM;
      return listView(host, menuModel(host.menu.themes, preference, host.system));
    },
    shadow: false,
  },
});
