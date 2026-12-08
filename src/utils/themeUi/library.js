/**
 * The library's side of the theme menu: reading the list of themes,
 * removing a theme of the library, and falling back — saying so — when the
 * chosen theme is no longer there (it was deleted in another window, or by
 * hand on the server).
 * @module utils/themeUi/library
 */

import { isLibraryTheme } from '#utils/theme/page/kept.js';
import { SYSTEM } from '#utils/theme/preference.js';
import { confirmAction } from '#utils/ui/confirm.js';
import { forgetTheme, resolveTheme } from '#utils/ui/theme.js';
import { showToast } from '#utils/ui/toast.js';
import { forgetRead, listThemes, readTheme, removeTheme } from './api.js';
import { chosenName, dependents } from './entries.js';
import { themeMenu } from './menuState.js';
import { preference, usePreference } from './tryOn.js';

/** The chosen theme that was last looked for on the server. */
let looked = '';

/**
 * The chosen theme is gone: follow the system again, and say so.
 * @param {string} id
 * @param {string} [name] - What it was called, when that is known
 */
export function fallBack(id, name = id) {
  if (preference() === id) usePreference(SYSTEM);
  forgetTheme(id);
  forgetRead(id);
  const now = chosenName([], resolveTheme(SYSTEM).id);
  const title = `The theme “${name}” is no longer in the library`;
  const detail = `The editor follows the system again — ${now} right now.`;
  showToast({ kind: 'info', title, detail });
  themeMenu.set({ said: `${title}. ${detail}` });
}

/**
 * See that the chosen theme, when it is one of the library, is still on
 * the server — once for each choice. Until it is read the browser shows
 * what it kept, which may be a theme that no longer exists.
 * @returns {Promise<void>}
 */
export async function checkChosen() {
  const id = preference();
  if (!isLibraryTheme(id) || looked === id) return;
  looked = id;
  try {
    await readTheme(id);
  } catch (err) {
    if (/** @type {any} */ (err).status === 404) fallBack(id);
    else console.warn(`[theme] could not look for the theme "${id}":`, err.message);
  }
}

/**
 * Read the list of themes; what was read of single themes is asked again
 * from then on. A chosen theme the list does not have is fallen back from.
 * @returns {Promise<void>}
 */
export async function loadThemes() {
  themeMenu.set({ list: 'loading', error: '' });
  forgetRead();
  try {
    const themes = await listThemes();
    themeMenu.set({ themes, list: 'ready' });
    const id = preference();
    if (isLibraryTheme(id) && !themes.some((theme) => theme.id === id)) fallBack(id);
  } catch (err) {
    themeMenu.set({ list: 'failed', error: /** @type {any} */ (err).message });
  }
}

/**
 * Remove a theme of the library, after asking. When it was the chosen one
 * the editor follows the system again.
 * @param {string} id
 * @returns {Promise<boolean>} true when it is gone
 */
export async function removeLibraryTheme(id) {
  const { themes } = themeMenu.get();
  const name = themes.find((theme) => theme.id === id)?.name || id;
  const built = dependents(themes, id);
  const chosen = preference() === id;
  const message = [
    `It is taken out of the library: its file (${id}.tokens.json) is deleted from the server. This cannot be undone — download it first to keep a copy.`,
    built.length
      ? `${built.join(', ')} build${built.length > 1 ? '' : 's'} on it and will have a problem.`
      : '',
    chosen ? 'It is the theme in use: the editor will follow the system again.' : '',
  ];
  const title = `Remove “${name}”?`;
  const text = message.filter(Boolean).join('\n\n');
  if (!(await confirmAction({ title, message: text, confirmLabel: 'Remove', danger: true }))) {
    return false;
  }
  themeMenu.set({ busy: id, said: '' });
  try {
    await removeTheme(id);
  } catch (err) {
    // Gone already (removed elsewhere) is as good as removed.
    if (/** @type {any} */ (err).status !== 404) {
      const said = `“${name}” could not be removed: ${/** @type {any} */ (err).message}.`;
      themeMenu.set({ busy: '', said });
      return false;
    }
  }
  if (chosen) usePreference(SYSTEM);
  forgetTheme(id);
  forgetRead(id);
  const left = themeMenu.get().themes.filter((theme) => theme.id !== id);
  const said = `Removed “${name}”.${chosen ? ' The editor follows the system again.' : ''}`;
  themeMenu.set({ busy: '', themes: left, said });
  return true;
}
