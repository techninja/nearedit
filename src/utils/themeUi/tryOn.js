/**
 * Trying a theme on the page and choosing one — the menu's side of
 * `#utils/ui/theme.js`. A theme that is tried shows on the whole page at
 * once and is not stored; choosing stores the preference, and for a theme
 * of the library keeps what the next page load needs to paint it.
 * @module utils/themeUi/tryOn
 */

import { store } from 'hybrids';
import AppState, { setAppState } from '#store/AppState.js';
import { THEME_TABLE } from '#utils/theme/builtin/index.js';
import { isLibraryTheme, keepTheme } from '#utils/theme/page/kept.js';
import { SYSTEM, pickTheme } from '#utils/theme/preference.js';
import { applyTheme, previewTheme, systemLook } from '#utils/ui/theme.js';
import { readTheme } from './api.js';
import { chosenEntry } from './entries.js';
import { themeMenu } from './menuState.js';

/** The entry last asked to be tried: an answer that arrives for another one is dropped. */
let wanted = '';

/** @returns {string} The stored preference: `system` or a theme's id */
export function preference() {
  const state = store.get(AppState);
  return store.ready(state) ? state.theme : SYSTEM;
}

/**
 * Show a built-in theme on the page for now.
 * @param {string} id
 */
function previewBuiltin(id) {
  previewTheme({ id, scheme: THEME_TABLE.schemes[id], variables: {} });
}

/**
 * Try an entry of the menu on the whole page, or stop trying. Trying the
 * chosen entry shows the page as it is.
 * @param {string} id - `system`, a theme's id, or '' to put the chosen theme back
 */
export function tryTheme(id) {
  wanted = id;
  if (themeMenu.get().active !== id) themeMenu.set({ active: id });
  if (!id || id === chosenEntry(preference())) return previewTheme(null);
  if (id === SYSTEM) return previewBuiltin(pickTheme(SYSTEM, systemLook(), THEME_TABLE).id);
  if (!isLibraryTheme(id)) return previewBuiltin(id);
  // A theme of the library has to be read; what shows meanwhile stays.
  readTheme(id).then(
    (answer) => {
      if (wanted === id) previewTheme(answer);
    },
    (err) => {
      if (wanted !== id) return;
      previewTheme(null);
      themeMenu.set({ said: `That theme could not be shown: ${err.message}.` });
    },
  );
  return undefined;
}

/**
 * Put a preference on the page and store it; what was being tried ends.
 * @param {string} chosen - `system` or a theme's id
 */
export function usePreference(chosen) {
  wanted = '';
  applyTheme(chosen);
  previewTheme(null);
  setAppState({ theme: chosen });
  if (themeMenu.get().active) themeMenu.set({ active: '' });
}

/**
 * Choose an entry of the menu: the page shows it from now on, and after a
 * reload without a flash.
 * @param {string} id - `system` or a theme's id
 * @returns {Promise<boolean>} false when a theme of the library could not be read
 */
export async function chooseTheme(id) {
  if (isLibraryTheme(id)) {
    try {
      keepTheme(await readTheme(id));
    } catch (err) {
      const gone = /** @type {any} */ (err).status === 404;
      const why = gone ? 'it is no longer in the library' : /** @type {any} */ (err).message;
      themeMenu.set({ said: `That theme could not be chosen: ${why}.` });
      return false;
    }
  }
  usePreference(id);
  return true;
}
