/**
 * Finding one's way in the rendered theme menu (`<theme-menu>`): its
 * parts, the entry a row stands for, the row the Tab key stops on.
 * @module utils/themeUi/menuDom
 */

/**
 * @typedef {Object} ThemeMenuProps
 * @property {string} shortcut - The shortcut that opens the menu, for the tooltip
 * @property {import('#store/AppState.js').AppStateShape} app
 * @property {import('./menuState.js').ThemeMenuState} menu
 * @property {import('./importState.js').ThemeImportState} file - A theme being brought in
 * @property {import('#utils/theme/preference.js').SystemLook} system
 * @property {boolean} opened - Internal: follows `menu.open`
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
export const options = (host) => [...host.querySelectorAll('[role="radio"]')].map(asElement);

/** @type {(node: Element) => HTMLElement} */
const asElement = (node) => /** @type {HTMLElement} */ (node);
