/**
 * The theme routes of the server, one function each
 * (docs/app-spec/THEMES.md § Routes): the list of themes, one theme with
 * its custom properties, reading a theme out of a file, removing one.
 * @module utils/themeUi/api
 */

import { api } from '#utils/api/http.js';

/**
 * A theme as `GET /api/themes` lists it.
 * @typedef {Object} ThemeEntry
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {'light'|'dark'} scheme
 * @property {'builtin'|'library'} source
 * @property {string} extends - The id of the theme it builds on, or ''
 * @property {Record<string, string>} swatches - bg, surface, text, accent, clipVideo,
 *   clipAudio, clipImage
 * @property {number} problems - How many problems its file has, warnings included
 * @property {number} errors - How many of them are errors
 */

/**
 * A problem the server found in a theme.
 * @typedef {{ path: string, message: string, level: 'error'|'warning' }} Problem
 */

/**
 * One theme as the server describes it (`GET /api/themes/:id`), and — with
 * `format`, `notes` and `stored` — what a file would be (`POST /api/themes/import`).
 * @typedef {Object} ThemeAnswer
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {'light'|'dark'} scheme
 * @property {string} source
 * @property {{ name: string }} theme - As written: `name` is '' when the file gives none
 * @property {Record<string, string>} roles - Every role, resolved
 * @property {Record<string, string>} variables - Every custom property
 * @property {Problem[]} problems
 * @property {'base16'|'tokens'} [format]
 * @property {string[]} [notes] - What a Base16 import moved so the theme reads
 * @property {boolean} [stored]
 */

/** The largest theme file the server takes, in bytes (`src/api/themes/limits.js`). */
export const MAX_THEME_BYTES = 64 * 1024;

/**
 * The id a file is looked at under before it has a name of its own: with it
 * the server describes any file it can read, whatever the file calls itself.
 */
export const TRIAL_ID = 'theme-being-tried';

const enc = encodeURIComponent;

/** Themes read since the list was last read: id → the request. @type {Map<string, Promise<ThemeAnswer>>} */
const read = new Map();

/** @returns {Promise<ThemeEntry[]>} The built-in themes, then the library's by name */
export const listThemes = async () => (await api('/themes')).themes || [];

/**
 * One theme, with its custom properties. Asked once; the answer is kept
 * until `forgetRead`.
 * @param {string} id
 * @returns {Promise<ThemeAnswer>} Rejects with an `ApiError` (404 when it is gone)
 */
export function readTheme(id) {
  const known = read.get(id);
  if (known) return known;
  const asked = api(`/themes/${enc(id)}`);
  read.set(id, asked);
  // A failure is not kept: the next call asks again.
  asked.catch(() => read.delete(id));
  return asked;
}

/**
 * Forget what was read of a theme (it changed or is gone), or of all of them.
 * @param {string} [id]
 */
export function forgetRead(id) {
  if (id) read.delete(id);
  else read.clear();
}

/**
 * What the text of a file would be as a theme. Nothing is stored.
 * @param {string} text - A Base16 scheme or a Design Tokens file
 * @returns {Promise<ThemeAnswer>} Rejects with 422 (`body.problems`) when it is neither
 */
export const tryImport = (text) => api('/themes/import', { body: { text, id: TRIAL_ID } });

/**
 * Keep a file's theme in the library.
 * @param {{ text: string, name: string, id: string, replace?: boolean }} file
 * @returns {Promise<ThemeAnswer>} Rejects with 409 when the id is taken and `replace` is not set
 */
export const storeImport = ({ text, name, id, replace = false }) =>
  api('/themes/import', { body: { text, name, id, store: true, replace } });

/** @param {string} id @returns {Promise<null>} */
export const removeTheme = (id) => api(`/themes/${enc(id)}`, { method: 'DELETE' });

/** @param {string} id @returns {string} Where the theme's Design Tokens file downloads from */
export const tokensUrl = (id) => `/api/themes/${enc(id)}/tokens`;
