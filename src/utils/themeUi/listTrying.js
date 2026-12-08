/**
 * Trying a theme while one is on it: the focus on a row of the list of
 * themes shows that theme on the whole page, and the mouse over a row
 * moves the focus there — so one theme is tried, whichever of pointer and
 * keyboard moved last. Leaving the rows puts the chosen theme back.
 * @module utils/themeUi/listTrying
 */

import { entryOf } from './menuDom.js';
import { tryTheme } from './tryOn.js';

/** @typedef {import('./menuDom.js').ThemeListHost} ThemeListHost */

/**
 * Focus on a theme tries it on the page.
 * @param {ThemeListHost} _host
 * @param {FocusEvent} event
 */
export function handleFocusIn(_host, event) {
  const entry = entryOf(event.target);
  if (entry) tryTheme(entry);
}

/**
 * Focus leaving the themes puts the chosen one back.
 * @param {ThemeListHost} host
 * @param {FocusEvent} event
 */
export function handleFocusOut(host, event) {
  if (!host.contains(/** @type {Node|null} */ (event.relatedTarget))) tryTheme('');
}

/**
 * The mouse moved onto a theme: the focus goes there. A pointer that only
 * happens to lie where the list appeared has not moved, and a finger that
 * scrolls the list is not trying themes.
 * @param {ThemeListHost} host
 * @param {PointerEvent} event
 */
export function handlePointerMove(host, event) {
  if (event.pointerType !== 'mouse' || (!event.movementX && !event.movementY)) return;
  const row = /** @type {Element} */ (event.target).closest?.('.theme-list-row');
  if (!row || row.contains(host.ownerDocument.activeElement)) return;
  /** @type {HTMLElement|null} */ (row.querySelector('[role="radio"]'))?.focus({
    preventScroll: true,
  });
}

/**
 * The mouse left the themes: the trying ends. Inside a menu the focus
 * stays in it, on no theme, so the arrow keys still work.
 * @param {ThemeListHost} host
 * @param {PointerEvent} event
 */
export function handlePointerLeave(host, event) {
  const active = /** @type {HTMLElement|null} */ (host.ownerDocument.activeElement);
  if (event.pointerType !== 'mouse' || !host.contains(active)) return;
  const around = /** @type {HTMLElement|null} */ (host.closest('[role="dialog"]'));
  if (around) around.focus({ preventScroll: true });
  else active.blur();
}
