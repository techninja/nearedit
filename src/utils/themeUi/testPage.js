/**
 * A clean start for the tests of the theme menu: the stand-in theme
 * server, the app state read anew, nothing tried, nothing open. In a
 * browser test (`startThemes`) the page itself is painted; a Node test
 * (`testPage`) first gets a root element, a localStorage and a system look
 * to paint on (`#utils/theme/testPage.js`). Not a test file itself, and not
 * part of the runtime API.
 * @module utils/themeUi/testPage
 */

import { store } from 'hybrids';
import AppState, { APP_STATE_KEY } from '#store/AppState.js';
import { forgetKept, keptTheme } from '#utils/theme/page/kept.js';
import { STORED } from '#utils/theme/preference.js';
import { fakeMatchMedia, fakeRoot, fakeStorage } from '#utils/theme/testPage.js';
import { answerConfirm, confirmState } from '#utils/ui/confirm.js';
import { applyTheme, previewTheme } from '#utils/ui/theme.js';
import { clearToasts, toastState } from '#utils/ui/toast.js';
import { forgetRead } from './api.js';
import { fakeThemeServer } from './fakeThemeServer.js';
import { NO_IMPORT, themeImport } from './importState.js';
import { themeMenu } from './menuState.js';

/** Let stored writes and answered requests land. @param {number} [ms] @returns {Promise<void>} */
export const settled = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

/** @type {(key: string) => any} What is stored under a key, parsed */
const read = (key) => JSON.parse(globalThis.localStorage.getItem(key) ?? 'null');

/**
 * @typedef {Object} ThemeTest
 * @property {ReturnType<typeof fakeThemeServer>} server
 * @property {() => string} shown - The theme on the page (`data-theme`)
 * @property {() => string} stored - The stored preference
 * @property {() => any} kept - The library theme the browser keeps
 * @property {() => string[]} toasts - The titles of the toasts on screen
 * @property {(yes: boolean) => Promise<string>} answer - Answer the confirm question on
 *   screen; resolves with its title
 * @property {() => void} close - Put everything back
 */

/**
 * Start from a clean state on the page there is.
 * @param {{ library?: Record<string, string|object>, down?: boolean, theme?: string }} [start] -
 *   The server's library (as `fakeThemeServer` takes it) and the stored preference
 * @returns {ThemeTest}
 */
export function startThemes(start = {}) {
  const storage = globalThis.localStorage;
  // What the app read of these themes earlier (in another test) is read again.
  for (const id of [keptTheme().id, start.theme, ...Object.keys(start.library || {})]) {
    if (id) forgetKept(id);
  }
  storage.removeItem(STORED.theme);
  if (start.theme) storage.setItem(APP_STATE_KEY, JSON.stringify({ theme: start.theme }));
  else storage.removeItem(APP_STATE_KEY);
  const server = fakeThemeServer(start);
  store.clear(AppState);
  // Read it at once: hybrids cannot clear a model twice without a read in between.
  store.get(AppState);
  clearToasts();
  forgetRead();
  themeMenu.set({ open: false, view: 'list', themes: [], list: 'idle', active: '', said: '' });
  themeImport.set({ ...NO_IMPORT });
  // The app paints only what differs from what it last painted: start from another theme.
  applyTheme(start.theme === 'paper' ? 'midnight' : 'paper');
  previewTheme(null);
  applyTheme(start.theme || 'system');
  return {
    server,
    shown: () => globalThis.document.documentElement.getAttribute('data-theme'),
    stored: () => read(APP_STATE_KEY)?.theme,
    kept: () => read(STORED.theme),
    toasts: () => toastState.get().toasts.map((toast) => toast.title),
    async answer(yes) {
      await settled();
      const title = confirmState.get().request?.title || '';
      answerConfirm(yes);
      await settled();
      return title;
    },
    close() {
      themeMenu.set({ open: false, view: 'list', active: '' });
      previewTheme(null);
      clearToasts();
      server.restore();
    },
  };
}

/**
 * The same in Node, on a stand-in for the page.
 * @param {{ library?: Record<string, string|object>, down?: boolean, dark?: boolean,
 *   theme?: string }} [start] - `dark`: what the system asks for (default: dark)
 * @returns {ThemeTest & { root: ReturnType<typeof fakeRoot> }}
 */
export function testPage(start = {}) {
  const root = fakeRoot();
  const globals = /** @type {any} */ (globalThis);
  globals.document = { documentElement: root };
  globals.localStorage = fakeStorage();
  globals.matchMedia = fakeMatchMedia({ dark: start.dark ?? true });
  const test = startThemes(start);
  return {
    ...test,
    root,
    close() {
      test.close();
      for (const name of ['document', 'localStorage', 'matchMedia']) delete globals[name];
    },
  };
}
