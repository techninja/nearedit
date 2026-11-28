/**
 * A page for the Node tests of the theme menu's state: a root element, a
 * localStorage and a system look to paint on (`#utils/theme/testPage.js`),
 * the app state read anew, and the stand-in theme server. Not a test file
 * itself, and not part of the runtime API.
 * @module utils/themeUi/testPage
 */

import { store } from 'hybrids';
import AppState, { APP_STATE_KEY } from '#store/AppState.js';
import { STORED } from '#utils/theme/preference.js';
import { fakeMatchMedia, fakeRoot, fakeStorage } from '#utils/theme/testPage.js';
import { answerConfirm, confirmState } from '#utils/ui/confirm.js';
import { applyTheme, previewTheme } from '#utils/ui/theme.js';
import { clearToasts, toastState } from '#utils/ui/toast.js';
import { forgetRead } from './api.js';
import { fakeThemeServer } from './fakeThemeServer.js';
import { NO_IMPORT, themeImport } from './importState.js';
import { themeMenu } from './menuState.js';

/** Let stored writes and answered requests land. @returns {Promise<void>} */
export const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

/**
 * Set the page up for one test.
 * @param {{ library?: Record<string, string>, down?: boolean, dark?: boolean,
 *   theme?: string }} [start] - The server's library, the system's look, and the
 *   stored preference
 * @returns {{ root: ReturnType<typeof fakeRoot>, server: ReturnType<typeof fakeThemeServer>,
 *   shown: () => string, stored: () => string, kept: () => any, toasts: () => string[],
 *   answer: (yes: boolean) => Promise<string>, close: () => void }}
 */
export function testPage(start = {}) {
  const root = fakeRoot();
  const globals = /** @type {any} */ (globalThis);
  globals.document = { documentElement: root };
  globals.localStorage = fakeStorage(
    start.theme ? { [APP_STATE_KEY]: { theme: start.theme } } : {},
  );
  globals.matchMedia = fakeMatchMedia({ dark: start.dark ?? true });
  const server = fakeThemeServer(start);
  store.clear(AppState);
  // Read it at once: hybrids cannot clear a model twice without a read in between.
  store.get(AppState);
  clearToasts();
  forgetRead();
  previewTheme(null);
  themeMenu.set({ open: false, view: 'list', themes: [], list: 'idle', active: '', said: '' });
  themeImport.set({ ...NO_IMPORT });
  // The app paints only what differs from what it last painted: start from another theme.
  applyTheme(start.theme === 'paper' ? 'midnight' : 'paper');
  applyTheme(start.theme || 'system');
  return {
    root,
    server,
    shown: () => root.attrs['data-theme'],
    stored: () => globals.localStorage.read(APP_STATE_KEY)?.theme,
    kept: () => globals.localStorage.read(STORED.theme),
    toasts: () => toastState.get().toasts.map((toast) => toast.title),
    /** Answer the confirm question on screen; resolves with its title. */
    async answer(yes) {
      await settled();
      const title = confirmState.get().request?.title || '';
      answerConfirm(yes);
      await settled();
      return title;
    },
    close() {
      previewTheme(null);
      clearToasts();
      server.restore();
      for (const name of ['document', 'localStorage', 'matchMedia']) delete globals[name];
    },
  };
}
