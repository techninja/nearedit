/**
 * What the theme menu does when it is used (`<theme-menu>`): opening and
 * closing, the keyboard, choosing a theme, removing one. Trying a theme
 * while the pointer or the focus is on it is in `menuTrying.js`.
 * @module utils/themeUi/menuEvents
 */

import { trapTab } from '#utils/ui/focus.js';
import { cancelImport, startImport } from './importRun.js';
import { loadThemes, removeLibraryTheme } from './library.js';
import { closeThemeMenu, toggleThemeMenu } from './menu.js';
import { entryOf, find, options, tabStop } from './menuDom.js';
import { chooseTheme } from './tryOn.js';

/** @typedef {import('./menuDom.js').ThemeMenuHost} ThemeMenuHost */

const STEPS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

/**
 * Close the menu and give the focus back to its button.
 * @param {ThemeMenuHost} host
 */
export function close(host) {
  closeThemeMenu();
  find(host, '.theme-menu-button')?.focus();
}

/** The button: open the menu, or close it. */
export function handleToggle() {
  toggleThemeMenu();
}

/**
 * The menu opened: the focus goes to the chosen theme.
 * @param {ThemeMenuHost} host
 * @param {boolean} open
 */
export function handleOpened(host, open) {
  if (!open) return;
  requestAnimationFrame(() => {
    if (host.menu.open) (tabStop(host) || find(host, '.theme-menu-panel'))?.focus();
  });
}

/**
 * After a render: focus that fell out of the menu because its row went
 * away (a removed theme) comes back in.
 * @param {ThemeMenuHost} host
 */
export function keepFocus(host) {
  const active = host.ownerDocument.activeElement;
  if (!host.menu.open || host.menu.view !== 'list') return;
  if (!active || active === host.ownerDocument.body) find(host, '.theme-menu-panel')?.focus();
}

/**
 * Leave one level: from a file back to the list, from the list out.
 * @param {ThemeMenuHost} host
 */
export function leave(host) {
  if (host.menu.view !== 'import') return close(host);
  cancelImport();
  return requestAnimationFrame(() => find(host, '.theme-menu-import')?.focus());
}

/**
 * Move to the next or previous theme, the first or the last.
 * @param {ThemeMenuHost} host
 * @param {KeyboardEvent} event
 */
function step(host, event) {
  const all = options(host);
  const row = /** @type {Element} */ (event.target).closest?.('.theme-menu-row');
  const at = all.indexOf(/** @type {HTMLElement} */ (row?.querySelector('[role="radio"]')));
  event.preventDefault();
  // From outside the list an arrow goes to the chosen theme first.
  if (at < 0 && event.key.startsWith('Arrow')) return void tabStop(host)?.focus();
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
  return void all[(to + all.length) % all.length]?.focus();
}

/**
 * Keys in the open menu: Escape leaves, Tab stays inside, the arrows walk
 * the themes, Delete removes a theme of the library.
 * @param {ThemeMenuHost} host
 * @param {KeyboardEvent} event
 */
export function handleKeydown(host, event) {
  if (!host.menu.open) return;
  event.stopPropagation(); // keys in the open menu are not editor shortcuts
  const panel = find(host, '.theme-menu-panel');
  if (event.key === 'Escape') {
    event.preventDefault();
    leave(host);
  } else if (!panel || trapTab(panel, event) || host.menu.view !== 'list') {
    return;
  } else if (STEPS.includes(event.key)) step(host, event);
  else if (event.key === 'Delete') {
    const entry = entryOf(event.target);
    if (entry && find(host, `[data-entry="${entry}"] .theme-menu-remove`)) {
      removeLibraryTheme(entry);
    }
  }
}

/**
 * Choose the theme of the row; the menu closes. A theme that is gone
 * leaves the menu open, on the list as it is now.
 * @param {ThemeMenuHost} host
 * @param {Event} event
 */
export async function handleChoose(host, event) {
  if (await chooseTheme(entryOf(event.currentTarget))) close(host);
  else loadThemes();
}

/** @param {ThemeMenuHost} _host @param {Event} event */
export function handleRemove(_host, event) {
  removeLibraryTheme(entryOf(event.currentTarget));
}

/** "Import a theme…": show where a file is given. */
export function handleImport() {
  startImport();
}
