/**
 * Opening and closing the theme menu. It is one menu for the whole app:
 * whichever bar is on screen shows it (`<theme-menu>`), and the command
 * "Switch theme…" opens it from the keyboard.
 * @module utils/themeUi/menu
 */

import { cancelImport } from './importRun.js';
import { loadThemes } from './library.js';
import { themeMenu } from './menuState.js';
import { tryTheme } from './tryOn.js';

/** Open the menu on its list of themes, and read the list again. */
export function openThemeMenu() {
  if (themeMenu.get().open) return;
  themeMenu.set({ open: true, view: 'list', active: '', said: '' });
  loadThemes();
}

/**
 * Close the menu. Whatever was being tried — an entry under the pointer, a
 * file that was not kept — leaves the page.
 */
export function closeThemeMenu() {
  if (!themeMenu.get().open) return;
  cancelImport();
  tryTheme('');
  themeMenu.set({ open: false, view: 'list', active: '' });
}

/** Open the menu, or close it when it is open. */
export function toggleThemeMenu() {
  if (themeMenu.get().open) closeThemeMenu();
  else openThemeMenu();
}
