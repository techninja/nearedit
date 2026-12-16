/**
 * What the list of themes does when it is used (`<theme-list>`): the
 * arrow keys walk the themes, pressing one chooses it, a theme of the
 * library can be removed. Trying a theme while one is on it is in
 * `listTrying.js`.
 * @module utils/themeUi/listEvents
 */

import { dispatch } from 'hybrids';
import { loadThemes, removeLibraryTheme } from './library.js';
import { entryOf, find, options } from './menuDom.js';
import { chooseTheme } from './tryOn.js';

/** @typedef {import('./menuDom.js').ThemeListHost} ThemeListHost */

/** The keys that move along the themes. */
export const STEPS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

/**
 * Keys on the themes: the arrows, Home and End move along them (around the
 * ends); Delete removes a theme of the library.
 * @param {ThemeListHost} host
 * @param {KeyboardEvent} event
 */
export function handleKeydown(host, event) {
  const entry = entryOf(event.target);
  if (!entry) return;
  if (event.key === 'Delete') {
    if (find(host, `[data-entry="${entry}"] .theme-list-remove`)) removeLibraryTheme(entry);
    return;
  }
  if (!STEPS.includes(event.key)) return;
  const all = options(host);
  const at = all.indexOf(find(host, `[data-entry="${entry}"] [role="radio"]`));
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
  event.preventDefault();
  all[(to + all.length) % all.length]?.focus();
}

/**
 * Choose the theme of the row, and say so with a bubbling `theme-chosen`
 * event (`detail: { id }`) — the menu closes on it. A theme that is gone
 * is not chosen: the list is read again.
 * @param {ThemeListHost} host
 * @param {Event} event
 */
export async function handleChoose(host, event) {
  const id = entryOf(event.currentTarget);
  if (await chooseTheme(id)) dispatch(host, 'theme-chosen', { detail: { id }, bubbles: true });
  else loadThemes();
}

/**
 * The bin of a row: remove its theme from the library, after asking.
 * @param {ThemeListHost} _host
 * @param {Event} event
 */
export function handleRemove(_host, event) {
  removeLibraryTheme(entryOf(event.currentTarget));
}
