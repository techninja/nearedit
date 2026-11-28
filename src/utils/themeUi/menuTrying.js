/**
 * Trying a theme while one is on it: the focus on a row of the theme menu
 * shows that theme on the whole page, and the mouse over a row moves the
 * focus there — so one theme is tried, whichever of pointer and keyboard
 * moved last. Leaving the rows puts the chosen theme back.
 * @module utils/themeUi/menuTrying
 */

import { entryOf, find } from './menuDom.js';
import { tryTheme } from './tryOn.js';

/** @typedef {import('./menuDom.js').ThemeMenuHost} ThemeMenuHost */

/**
 * Focus on a theme tries it on the page.
 * @param {ThemeMenuHost} _host
 * @param {FocusEvent} event
 */
export function handleFocusIn(_host, event) {
  const entry = entryOf(event.target);
  if (entry) tryTheme(entry);
}

/**
 * Focus leaving the themes puts the chosen one back.
 * @param {ThemeMenuHost} _host
 * @param {FocusEvent} event
 */
export function handleFocusOut(_host, event) {
  const list = /** @type {HTMLElement} */ (event.currentTarget);
  if (!list.contains(/** @type {Node|null} */ (event.relatedTarget))) tryTheme('');
}

/**
 * The mouse moved onto a theme: the focus goes there. A pointer that only
 * happens to lie where the menu opened has not moved, and a finger that
 * scrolls the list is not trying themes.
 * @param {ThemeMenuHost} host
 * @param {PointerEvent} event
 */
export function handlePointerMove(host, event) {
  if (event.pointerType !== 'mouse' || (!event.movementX && !event.movementY)) return;
  const row = /** @type {Element} */ (event.target).closest?.('.theme-menu-row');
  if (!row || row.contains(host.ownerDocument.activeElement)) return;
  /** @type {HTMLElement|null} */ (row.querySelector('[role="radio"]'))?.focus({
    preventScroll: true,
  });
}

/**
 * The mouse left the themes: the trying ends. The focus stays in the menu,
 * on no theme, so the arrow keys still work.
 * @param {ThemeMenuHost} host
 * @param {PointerEvent} event
 */
export function handlePointerLeave(host, event) {
  const list = /** @type {HTMLElement} */ (event.currentTarget);
  if (event.pointerType !== 'mouse' || !list.contains(host.ownerDocument.activeElement)) return;
  find(host, '.theme-menu-panel')?.focus({ preventScroll: true });
}
