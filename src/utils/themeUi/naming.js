/**
 * The name a theme is kept under, and the id that follows from it — the
 * name of its file — with what stands in the way: no name, a name that
 * makes no id, the id of a built-in theme. Pure.
 * @module utils/themeUi/naming
 */

import { isBuiltinTheme } from '#utils/theme/builtin/index.js';
import { TOKENS_SUFFIX } from '#utils/theme/designTokens.js';
import { THEME_LIMITS, themeIdFrom } from '#utils/theme/model.js';

/**
 * @typedef {Object} Naming
 * @property {string} id - The id the theme would be kept under; '' when none can be made
 * @property {string} file - The name of its file in the library; '' without an id
 * @property {string} issue - Why it cannot be kept under this name, in plain words; '' when it can
 * @property {string} replaces - The name of the library theme it would replace; '' when none
 */

/**
 * A name read off a file's name: `gruvbox-dark-medium.yaml` → "gruvbox dark medium".
 * @param {string} fileName
 * @returns {string}
 */
export function nameFromFile(fileName) {
  const base = String(fileName || '')
    .replace(/^.*[\\/]/, '')
    .replace(/(\.tokens)?\.(json|ya?ml|txt)$/i, '');
  return base
    .replace(/[-_.]+/g, ' ')
    .trim()
    .slice(0, THEME_LIMITS.name);
}

/**
 * What keeping a theme under a name means.
 * @param {string} name - As the person typed it
 * @param {import('./api.js').ThemeEntry[]} themes - The themes there are
 * @param {string} [fileName] - The file it came from: its name makes the id when the
 *   theme's name cannot (a name without Latin letters or digits)
 * @returns {Naming}
 */
export function naming(name, themes, fileName = '') {
  const typed = String(name || '').trim();
  const id = themeIdFrom(typed) || (typed ? themeIdFrom(nameFromFile(fileName)) : '');
  const none = { id: '', file: '', replaces: '' };
  if (!typed) return { ...none, issue: 'Give the theme a name to keep it.' };
  if (typed.length > THEME_LIMITS.name) {
    return { ...none, issue: `A name may be at most ${THEME_LIMITS.name} characters.` };
  }
  if (!id) {
    const issue =
      'This name makes no file name. Use some letters or digits — and not just “system”, “light” or “dark”, which mean something else here.';
    return { ...none, issue };
  }
  const file = `${id}${TOKENS_SUFFIX}`;
  if (isBuiltinTheme(id)) {
    const issue = `“${typed}” is a built-in theme. Give yours another name to keep it.`;
    return { id, file, issue, replaces: '' };
  }
  const there = themes.find((theme) => theme.id === id && theme.source !== 'builtin');
  return { id, file, issue: '', replaces: there ? there.name : '' };
}
