/**
 * Where the keyboard focus is while the theme menu opens, changes and
 * closes: it starts on the chosen theme — never on another one, which
 * would try that theme on the page — stays in the menu when a row goes
 * away, and goes back to where it was when the menu closes.
 * @module utils/themeUi/menuFocus
 */

import { find } from './menuDom.js';

/** @typedef {import('./menuDom.js').ThemeMenuHost} ThemeMenuHost */

/**
 * Menus whose focus waits for the chosen theme: when they opened its row
 * was not there yet (the library was still being read).
 * @type {WeakSet<HTMLElement>}
 */
const arriving = new WeakSet();

/** What had the focus before a menu opened. @type {WeakMap<HTMLElement, Element|null>} */
const returnTo = new WeakMap();

/** @type {(host: HTMLElement) => HTMLElement|null} */
const chosenRow = (host) => find(host, '[role="radio"][aria-checked="true"]');

/**
 * The menu closed: the focus goes back to what had it — the menu's button
 * when that was pressed; the page itself when the shortcut opened the menu
 * from there, so that the next key is the editor's again. Focus that is
 * somewhere else on the page by now is left alone.
 * @param {ThemeMenuHost} host
 */
function giveFocusBack(host) {
  const before = /** @type {HTMLElement|null} */ (returnTo.get(host));
  returnTo.delete(host);
  const page = host.ownerDocument.body;
  const active = /** @type {HTMLElement|null} */ (host.ownerDocument.activeElement);
  if (active && active !== page && !host.contains(active)) return;
  if (before && before !== page && before.isConnected) before.focus({ preventScroll: true });
  else if (active && active !== page) active.blur();
}

/**
 * The menu opened: the focus goes to the chosen theme. It closed: the
 * focus goes back.
 * @param {ThemeMenuHost} host
 * @param {boolean} open
 * @param {boolean|undefined} was
 */
export function handleOpened(host, open, was) {
  arriving.delete(host);
  if (!open) return void (was && giveFocusBack(host));
  returnTo.set(host, host.ownerDocument.activeElement);
  return void requestAnimationFrame(() => {
    if (!host.menu.open) return;
    if (!chosenRow(host)) arriving.add(host);
    (chosenRow(host) || find(host, '.theme-menu-panel'))?.focus();
  });
}

/**
 * Back from bringing a theme in (Cancel, Escape, the back button): the
 * focus goes to "Import a theme…", where one left the list.
 * @param {ThemeMenuHost} host
 * @param {string} view
 * @param {string|undefined} was
 */
export function handleView(host, view, was) {
  if (view !== 'list' || was !== 'import') return;
  requestAnimationFrame(() => {
    if (host.menu.open) find(host, '.theme-menu-import')?.focus();
  });
}

/**
 * After a render: the focus moves on to the chosen theme once its row is
 * there, and focus that fell out of the menu because its row went away (a
 * removed theme) comes back in. A frame later, not at once: a render may
 * run while the focus is on its way from one control to the next.
 * @param {ThemeMenuHost} host
 */
export function keepFocus(host) {
  requestAnimationFrame(() => {
    if (!host.menu.open || host.menu.view !== 'list') return;
    const panel = find(host, '.theme-menu-panel');
    const active = host.ownerDocument.activeElement;
    if (arriving.has(host) && active === panel && chosenRow(host)) chosenRow(host).focus();
    if (active !== panel) arriving.delete(host); // one has moved on
    if (!active || active === host.ownerDocument.body) panel?.focus();
  });
}
