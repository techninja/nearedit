/**
 * The theme menu as data: what the list of themes, the stored preference
 * and the system's look make of it — the entry that follows the system
 * (and which theme that is right now), the built-in themes, the library's,
 * and which one is chosen. Pure.
 * @module utils/themeUi/entries
 */

import { BUILTIN_THEMES, THEME_TABLE } from '#utils/theme/builtin/index.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { SYSTEM, pickTheme } from '#utils/theme/preference.js';
import { effectiveTheme } from '#utils/theme/resolve.js';

/** @typedef {import('./api.js').ThemeEntry} ThemeEntry */

/** The colours a theme is shown by: role ids, as `GET /api/themes` gives them. */
export const SWATCH_ROLES = [
  ...['bg', 'surface', 'text', 'accent'],
  ...['clipVideo', 'clipAudio', 'clipImage'],
];

/**
 * A row of the menu: a theme, and whether it is the chosen one.
 * @typedef {ThemeEntry & { checked: boolean }} MenuRow
 */

/**
 * The menu.
 * @typedef {Object} MenuModel
 * @property {{ id: string, checked: boolean, now: ThemeEntry }} system - "Follow the
 *   system", and the theme the system gives right now
 * @property {MenuRow[]} builtin
 * @property {MenuRow[]} library
 * @property {string} chosen - The id of the checked row
 */

const NO_PROBLEMS = Object.freeze({ extends: '', problems: 0, errors: 0 });

/** @type {ThemeEntry[]|null} */
let builtins = null;

/**
 * The built-in themes as the server would list them, from the model the
 * page already has — so the menu has them before the list arrives, and
 * when it cannot be read.
 * @returns {ThemeEntry[]}
 */
export function builtinEntries() {
  builtins ||= BUILTIN_THEMES.map((theme) => {
    const { id, name, description, scheme, roles } = effectiveTheme(normalizeTheme(theme));
    const swatches = Object.fromEntries(SWATCH_ROLES.map((role) => [role, roles[role]]));
    return { id, name, description, scheme, swatches, source: 'builtin', ...NO_PROBLEMS };
  });
  return builtins;
}

/**
 * The row a preference checks.
 * @param {unknown} preference - `system`, a theme's id, or the old `light` / `dark`
 * @returns {string} `system`, or a theme's id (the old values pin the system's two themes)
 */
export function chosenEntry(preference) {
  if (preference === 'light' || preference === 'dark') return THEME_TABLE.system[preference];
  return typeof preference === 'string' && preference ? preference : SYSTEM;
}

/**
 * @param {ThemeEntry[]} themes - The server's list; empty while it is not read
 * @param {unknown} preference
 * @param {import('#utils/theme/preference.js').SystemLook} system
 * @returns {MenuModel}
 */
export function menuModel(themes, preference, system) {
  const all = themes.length ? themes : builtinEntries();
  const chosen = chosenEntry(preference);
  const given = pickTheme(SYSTEM, system, THEME_TABLE).id;
  const now = [...all, ...builtinEntries()].find((theme) => theme.id === given);
  /** @type {(theme: ThemeEntry) => MenuRow} */
  const row = (theme) => ({ ...theme, checked: theme.id === chosen });
  return {
    system: { id: SYSTEM, checked: chosen === SYSTEM, now },
    builtin: all.filter((theme) => theme.source === 'builtin').map(row),
    library: all.filter((theme) => theme.source !== 'builtin').map(row),
    chosen,
  };
}

/**
 * @param {ThemeEntry[]} themes
 * @param {unknown} preference
 * @returns {string} What the chosen theme is called; the id when the list does not have it
 */
export function chosenName(themes, preference) {
  const id = chosenEntry(preference);
  if (id === SYSTEM) return '';
  const found = [...themes, ...builtinEntries()].find((theme) => theme.id === id);
  return found?.name || id;
}

/**
 * The themes of the library that build on a theme, by name: removing it
 * leaves them with a problem.
 * @param {ThemeEntry[]} themes
 * @param {string} id
 * @returns {string[]}
 */
export function dependents(themes, id) {
  return themes.filter((theme) => theme.extends === id).map((theme) => theme.name);
}

/**
 * What a row is, for the tooltip of its button and for a screen reader.
 * @param {ThemeEntry} theme
 * @returns {string} e.g. "Dark, in your library — A Base16 scheme by … — its file has 2 problems"
 */
export function aboutTheme(theme) {
  const where = theme.source === 'builtin' ? 'built in' : 'in your library';
  const scheme = theme.scheme === 'light' ? 'Light' : 'Dark';
  const broken =
    theme.errors > 0
      ? `its file has ${theme.errors === 1 ? 'a problem' : `${theme.errors} problems`}: what it does not give is found by rule`
      : '';
  return [`${scheme}, ${where}`, theme.description, broken].filter(Boolean).join(' — ');
}
