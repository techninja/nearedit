/**
 * What bringing a theme in does when it is used (`<theme-import>`):
 * picking a file, pasting its text, naming the theme, keeping it or
 * leaving.
 * @module utils/themeUi/importEvents
 */

import { cancelImport, keepImported, tryFile, tryText } from './importRun.js';
import { themeImport } from './importState.js';
import { closeThemeMenu } from './menu.js';

/**
 * @typedef {Object} ThemeImportProps
 * @property {import('./importState.js').ThemeImportState} state
 * @property {import('./menuState.js').ThemeMenuState} menu
 * @property {string} step - Internal: follows `state.step`
 * @property {boolean} entered - Internal: moves the focus in when it appears
 * @typedef {ThemeImportProps & HTMLElement} ThemeImportHost
 */

/**
 * Move the focus to where this step begins.
 * @param {HTMLElement} host
 */
export function focusStart(host) {
  requestAnimationFrame(() => {
    /** @type {HTMLElement|null} */ (host.querySelector('[data-autofocus]'))?.focus();
  });
}

/**
 * The step changed (a file was read, or refused): the focus follows.
 * @param {ThemeImportHost} host
 * @param {string} step
 * @param {string|undefined} was
 */
export function handleStep(host, step, was) {
  if (was !== undefined && step !== was) focusStart(host);
}

/** Back to the list of themes; the page goes back to the chosen theme. */
export function handleCancel() {
  cancelImport();
}

/**
 * "Choose a file…": open the system's file picker.
 * @param {ThemeImportHost} host
 */
export function handlePick(host) {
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
  tryText(themeImport.get().pasted);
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
  if (await keepImported()) closeThemeMenu();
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
