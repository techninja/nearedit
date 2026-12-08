/**
 * What bringing a theme in does when it is used (`<theme-import>`, then
 * `<theme-trial>`): picking a file, pasting its text, naming the theme,
 * keeping it or leaving.
 * @module utils/themeUi/importEvents
 */

import { cancelImport, keepImported, tryFile, tryText } from './importRun.js';
import { themeImport } from './importState.js';
import { closeThemeMenu } from './menu.js';

/**
 * What both steps have: `<theme-import>` and `<theme-trial>`.
 * @typedef {Object} ThemeImportProps
 * @property {import('./importState.js').ThemeImportState} state
 * @property {import('./menuState.js').ThemeMenuState} menu
 * @property {boolean} entered - Internal: moves the focus in when it appears
 * @typedef {ThemeImportProps & HTMLElement} ThemeImportHost
 */

/**
 * A step appeared: the focus goes to where it begins.
 * @param {HTMLElement} host
 * @returns {() => void} disconnect
 */
export function connectStep(host) {
  requestAnimationFrame(() => {
    /** @type {HTMLElement|null} */ (host.querySelector('[data-autofocus]'))?.focus();
  });
  return () => {};
}

/** Back to the list of themes; the page goes back to the chosen theme. */
export function handleCancel() {
  cancelImport();
}

/**
 * While the server is asked, the buttons stay as they are — a button that
 * is switched off loses the focus — and a second press does nothing.
 * @returns {boolean}
 */
const busy = () => Boolean(themeImport.get().busy);

/**
 * "Choose a file…": open the system's file picker.
 * @param {ThemeImportHost} host
 */
export function handlePick(host) {
  if (busy()) return;
  /** @type {HTMLInputElement|null} */ (host.querySelector('.theme-import-file'))?.click();
}

/**
 * A file was picked.
 * @param {ThemeImportHost} _host
 * @param {Event} event
 */
export function handleFile(_host, event) {
  const input = /** @type {HTMLInputElement} */ (event.target);
  const file = input.files?.[0];
  input.value = ''; // the same file can be picked again
  if (file) tryFile(file);
}

/**
 * @param {ThemeImportHost} _host
 * @param {Event} event
 */
export function handlePasted(_host, event) {
  themeImport.set({ pasted: /** @type {HTMLTextAreaElement} */ (event.target).value });
}

/**
 * Text pasted into the field is looked at straight away.
 * @param {ThemeImportHost} _host
 * @param {ClipboardEvent} event
 */
export function handlePaste(_host, event) {
  const field = /** @type {HTMLTextAreaElement} */ (event.target);
  // The field holds the pasted text only after this event.
  setTimeout(() => {
    themeImport.set({ pasted: field.value });
    if (field.value.trim()) tryText(field.value);
  });
}

/** "Try it": look at the text in the field. */
export function handleTryPasted() {
  if (!busy()) tryText(themeImport.get().pasted);
}

/**
 * @param {ThemeImportHost} _host
 * @param {Event} event
 */
export function handleName(_host, event) {
  themeImport.set({ name: /** @type {HTMLInputElement} */ (event.target).value });
}

/** "Keep": store the theme and use it; the menu closes. */
export async function handleKeep() {
  if (!busy() && (await keepImported())) closeThemeMenu();
}

/**
 * Enter in the name field keeps the theme.
 * @param {ThemeImportHost} _host
 * @param {KeyboardEvent} event
 */
export function handleNameKey(_host, event) {
  if (event.key !== 'Enter' || event.isComposing) return;
  event.preventDefault();
  handleKeep();
}
