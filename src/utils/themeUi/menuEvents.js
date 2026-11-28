/**
 * What the theme menu does when it is used (`<theme-menu>`): opening and
 * closing, Escape and Tab, and the way to bringing a theme in. What the
 * list of themes does is in `listEvents.js`; where the focus goes when the
 * menu opens and closes, in `menuFocus.js`.
 * @module utils/themeUi/menuEvents
 */

import { cancelImport, startImport } from './importRun.js';
import { STEPS } from './listEvents.js';
import { closeThemeMenu, toggleThemeMenu } from './menu.js';
import { find, keepTab, tabStop } from './menuDom.js';

/** @typedef {import('./menuDom.js').ThemeMenuHost} ThemeMenuHost */

/** Close the menu: a theme was chosen, or the page behind it was pressed. */
export function close() {
  closeThemeMenu();
}

/** The button: open the menu, or close it. */
export function handleToggle() {
  toggleThemeMenu();
}

/**
 * Leave one level: from a file back to the list, from the list out.
 * @param {ThemeMenuHost} host
 */
export function leave(host) {
  if (host.menu.view !== 'import') return close();
  cancelImport();
  return requestAnimationFrame(() => find(host, '.theme-menu-import')?.focus());
}

/**
 * Keys in the open menu: Escape leaves, Tab stays inside, and an arrow
 * pressed outside the themes goes to the chosen one. Nothing typed here is
 * an editor shortcut.
 * @param {ThemeMenuHost} host
 * @param {KeyboardEvent} event
 */
export function handleKeydown(host, event) {
  if (!host.menu.open) return;
  event.stopPropagation();
  const panel = find(host, '.theme-menu-panel');
  if (event.key === 'Escape') {
    event.preventDefault();
    leave(host);
  } else if (!panel || keepTab(panel, event) || host.menu.view !== 'list') {
    return;
  } else if (STEPS.includes(event.key) && !event.defaultPrevented) {
    event.preventDefault();
    tabStop(host)?.focus();
  }
}

/** "Import a theme…": show where a file is given. */
export function handleImport() {
  startImport();
}
