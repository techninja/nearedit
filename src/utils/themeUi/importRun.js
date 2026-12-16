/**
 * Bringing a theme in from a file: the text is sent to the server, which
 * says what theme it would be; the page then shows that theme on itself,
 * and nothing is kept until the person says so. Keeping stores it in the
 * library under the id its name makes — asking first when a theme is
 * there already — and chooses it.
 * @module utils/themeUi/importRun
 */

import { keepTheme } from '#utils/theme/page/kept.js';
import { confirmAction } from '#utils/ui/confirm.js';
import { previewTheme } from '#utils/ui/theme.js';
import { showToast } from '#utils/ui/toast.js';
import { MAX_THEME_BYTES, forgetRead, storeImport, tryImport } from './api.js';
import { NO_IMPORT, themeImport } from './importState.js';
import { loadThemes } from './library.js';
import { themeMenu } from './menuState.js';
import { nameFromFile, naming } from './naming.js';
import { refusalWords } from './plainWords.js';
import { tryTheme, usePreference } from './tryOn.js';

/** Counts what was asked of the server: an answer to an earlier question is dropped. */
let asked = 0;

/** Show the view where a file is given. Whatever was being tried ends. */
export function startImport() {
  asked += 1;
  tryTheme('');
  themeImport.set({ ...NO_IMPORT });
  themeMenu.set({ view: 'import', said: '' });
}

/** Leave the import: the page goes back to the chosen theme, nothing is kept. */
export function cancelImport() {
  asked += 1;
  previewTheme(null);
  themeImport.set({ ...NO_IMPORT });
  if (themeMenu.get().view === 'import') themeMenu.set({ view: 'list' });
}

/**
 * Look at a theme given as text: ask the server what it would be and show
 * it on the page.
 * @param {string} text - A Base16 scheme (YAML or JSON) or a Design Tokens file
 * @param {string} [fileName] - The file it came from
 * @returns {Promise<boolean>} true when the page shows it
 */
export async function tryText(text, fileName = '') {
  const turn = (asked += 1);
  const fresh = { ...NO_IMPORT, pasted: themeImport.get().pasted, text, fileName };
  // A theme that was being looked at stays on the page until this one is read.
  themeImport.set({ ...fresh, busy: 'Reading…' });
  try {
    if (!text.trim()) throw new Error('There is nothing in it: a theme file has colours');
    const answer = await tryImport(text);
    if (turn !== asked) return false;
    const name = answer.theme?.name || nameFromFile(fileName);
    themeImport.set({ step: 'try', busy: '', answer, name });
    previewTheme(answer);
    return true;
  } catch (err) {
    if (turn !== asked) return false;
    previewTheme(null);
    themeImport.set({ busy: '', ...refusalWords(err) });
    return false;
  }
}

/**
 * Look at a theme file that was picked or dropped.
 * @param {{ name: string, size: number, text: () => Promise<string> }} file - A `File`
 * @returns {Promise<boolean>}
 */
export async function tryFile(file) {
  if (file.size > MAX_THEME_BYTES) {
    asked += 1;
    previewTheme(null);
    const error = `“${file.name}” is too large to be a theme: a theme is at most 64 KB.`;
    themeImport.set({ ...NO_IMPORT, pasted: themeImport.get().pasted, error });
    return false;
  }
  return tryText(await file.text(), file.name);
}

/**
 * Store the file, asking before it takes the place of a theme.
 * @param {{ text: string, name: string, id: string }} file
 * @returns {Promise<import('./api.js').ThemeAnswer|null>} null when the person said no
 */
async function storeAsking(file) {
  try {
    return await storeImport(file);
  } catch (err) {
    if (/** @type {any} */ (err).status !== 409) throw err;
  }
  const { replaces } = naming(file.name, themeMenu.get().themes, themeImport.get().fileName);
  const title = `Replace “${replaces || file.id}”?`;
  const message = `A theme with the id “${file.id}” is in the library already. Keeping this one replaces it; the one that is there cannot be brought back.`;
  const yes = await confirmAction({ title, message, confirmLabel: 'Replace', danger: true });
  return yes ? storeImport({ ...file, replace: true }) : null;
}

/**
 * Keep the theme that is being looked at: store it in the library and
 * choose it.
 * @returns {Promise<boolean>} true when it is kept
 */
export async function keepImported() {
  const { text, name, fileName, answer } = themeImport.get();
  const { id, issue } = naming(name, themeMenu.get().themes, fileName);
  if (!answer || issue) return false;
  themeImport.set({ busy: 'Keeping…', error: '', problems: [] });
  try {
    const stored = await storeAsking({ text, name: name.trim(), id });
    if (!stored) return (themeImport.set({ busy: '' }), false);
    forgetRead(id);
    keepTheme(stored);
    usePreference(id);
    themeImport.set({ ...NO_IMPORT });
    themeMenu.set({ view: 'list' });
    const title = `“${stored.name}” is in your library`;
    showToast({ kind: 'success', title, detail: 'It is the theme in use now.' });
    loadThemes();
    return true;
  } catch (err) {
    themeImport.set({ busy: '', ...refusalWords(err) });
    return false;
  }
}
