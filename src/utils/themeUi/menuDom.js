/**
 * Finding one's way in the rendered theme menu (`<theme-menu>` and the
 * `<theme-list>` inside it): its parts, the entry a row stands for, the
 * row the Tab key stops on, and keeping Tab inside the open menu.
 * @module utils/themeUi/menuDom
 */

import { focusables } from '#utils/ui/focus.js';

/**
 * @typedef {Object} ThemeListProps
 * @property {import('#store/AppState.js').AppStateShape} app
 * @property {import('./menuState.js').ThemeMenuState} menu
 * @property {import('#utils/theme/preference.js').SystemLook} system
 * @typedef {ThemeListProps & HTMLElement} ThemeListHost
 */

/**
 * @typedef {Object} ThemeMenuProps
 * @property {string} shortcut - The shortcut that opens the menu, for the tooltip
 * @property {import('#store/AppState.js').AppStateShape} app
 * @property {import('./menuState.js').ThemeMenuState} menu
 * @property {import('./importState.js').ThemeImportState} file - A theme being brought in
 * @property {import('#utils/theme/preference.js').SystemLook} system
 * @property {boolean} opened - Internal: follows `menu.open`
 * @property {string} view - Internal: follows `menu.view`
 * @property {boolean} watching - Internal: looks for the chosen theme while connected
 * @typedef {ThemeMenuProps & HTMLElement} ThemeMenuHost
 */

/**
 * @param {HTMLElement} host
 * @param {string} selector
 * @returns {HTMLElement|null}
 */
export const find = (host, selector) => host.querySelector(selector);

/**
 * @param {EventTarget|null} target - Something inside a row
 * @returns {string} The entry the row stands for: `system` or a theme's id; '' outside a row
 */
export function entryOf(target) {
  const row = /** @type {Element|null} */ (target)?.closest?.('[data-entry]');
  return /** @type {HTMLElement|null} */ (row)?.dataset.entry || '';
}

/**
 * The row the Tab key stops on: the one being tried, else the chosen one.
 * @param {HTMLElement} host
 * @returns {HTMLElement|null}
 */
export const tabStop = (host) =>
  find(host, '[role="radio"][tabindex="0"]') || find(host, '[role="radio"]');

/**
 * @param {HTMLElement} host
 * @returns {HTMLElement[]} The themes' buttons, top to bottom
 */
export const options = (host) =>
  [...host.querySelectorAll('[role="radio"]')].map((node) => /** @type {HTMLElement} */ (node));

/**
 * Keep Tab and Shift+Tab inside the open menu, wrapping at both ends. The
 * rows the Tab key does not stop on (every theme but one, and the buttons
 * of the rows one is not on) are skipped — the arrow keys reach them.
 * @param {HTMLElement} panel
 * @param {KeyboardEvent} event - A keydown event
 * @returns {boolean} true when the event was a Tab that had to be redirected
 */
export function keepTab(panel, event) {
  if (event.key !== 'Tab') return false;
  const stops = focusables(panel).filter((control) => control.tabIndex >= 0);
  const active = panel.ownerDocument.activeElement;
  const [first, last] = [stops[0], stops[stops.length - 1]];
  const inside = panel.contains(active) && active !== panel;
  if (inside && active !== (event.shiftKey ? first : last)) return false;
  event.preventDefault();
  ((event.shiftKey ? last : first) || panel).focus();
  return true;
}
