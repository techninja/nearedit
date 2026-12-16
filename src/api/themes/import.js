/**
 * Reading a theme out of a file someone brings — a Design Tokens document
 * or a Base16 scheme, as text — and storing it when asked. What the file
 * would be is answered first, with its problems, so a person can look
 * before keeping it. Contract: docs/app-spec/THEMES.md § Routes.
 * @module api/themes/import
 */

import { isPlainObject } from '#utils/edl/jsonBag.js';
import { BASE16_NAMES, parseBase16 } from '#utils/theme/base16.js';
import { fromBase16 } from '#utils/theme/base16Map.js';
import { builtinTheme } from '#utils/theme/builtin/index.js';
import { VENDOR, toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme, themeIdFrom } from '#utils/theme/model.js';
import { idProblem } from '#utils/theme/validate.js';
import { HttpError } from '../lib/httpErrors.js';
import { invalid } from './errors.js';
import { describe, openTheme, openTokens } from './library.js';
import { MAX_THEME_BYTES } from './limits.js';
import { storeTheme } from './write.js';

/**
 * What a file's text holds.
 * @typedef {Object} Read
 * @property {'tokens'|'base16'} format
 * @property {Record<string, any>} tokens - Its Design Tokens document: the
 *   file itself, or the scheme mapped onto the roles
 * @property {string} name - The name the file gives the theme
 * @property {string[]} notes - Base16: what was moved so the theme reads
 */

/**
 * @param {string} text
 * @returns {Read}
 * @throws {import('./errors.js').InvalidTheme} 422 when the text is neither kind of file
 */
function readText(text) {
  let yaml = text;
  if (text.trimStart().startsWith('{')) {
    let json;
    try {
      json = JSON.parse(text);
    } catch (err) {
      throw invalid('text', `is not JSON: ${err.message}`);
    }
    // A Base16 scheme may also come as JSON: the same keys, with or without `palette`.
    const flat = isPlainObject(json?.palette) ? { ...json, ...json.palette } : json;
    if (!BASE16_NAMES.some((name) => Object.hasOwn(flat, name))) {
      const name = openTokens('', json).written.name;
      return { format: 'tokens', tokens: json, name, notes: [] };
    }
    const pairs = Object.entries(flat).filter(([, value]) => typeof value === 'string');
    yaml = pairs.map(([key, value]) => `${key}: "${value}"`).join('\n');
  }
  const { scheme, problem } = parseBase16(yaml);
  if (!scheme) throw invalid('text', `is not a Base16 scheme: it ${problem}`);
  const { theme, notes } = fromBase16(scheme);
  const tokens = toDesignTokens(normalizeTheme(theme, ''));
  return { format: 'base16', tokens, name: theme.name, notes };
}

/**
 * Read a theme out of a file's text, and store it when asked.
 * @param {unknown} body - `{ text, id?, name?, store?, replace? }`: `id` and
 *   `name` for the theme (default: the file's name, and an id made from it);
 *   `store` keeps it in the library; `replace` lets it take the place of a
 *   theme that is there
 * @returns {ReturnType<typeof describe> & { format: string, notes: string[], stored: boolean }}
 * @throws {HttpError} 409 when storing would replace a theme and `replace` is not set; 413; 422
 */
export function importTheme(body) {
  const sent = isPlainObject(body) ? /** @type {Record<string, any>} */ (body) : {};
  if (typeof sent.text !== 'string' || !sent.text.trim()) {
    throw invalid('text', 'is required: the text of the file');
  }
  if (Buffer.byteLength(sent.text) > MAX_THEME_BYTES) {
    throw new HttpError(413, `A theme may be at most ${MAX_THEME_BYTES / 1024} KB`);
  }
  const read = readText(sent.text);
  const renamed = typeof sent.name === 'string' && sent.name.trim() ? sent.name.trim() : '';
  const id = sent.id ?? themeIdFrom(renamed || read.name);
  if (idProblem(id)) {
    throw invalid(
      'id',
      `${idProblem(id)}${sent.id === undefined ? ' — give the theme an id' : ''}`,
    );
  }
  if (builtinTheme(id)) throw invalid('id', `"${id}" is a built-in theme: choose another id`);
  // The file is kept as it came — what other tools wrote into it stays; only the name may change.
  const own = { ...read.tokens.$extensions?.[VENDOR], name: renamed };
  const tokens = renamed
    ? { ...read.tokens, $extensions: { ...read.tokens.$extensions, [VENDOR]: own } }
    : read.tokens;
  const opened = openTokens(id, tokens);
  const extra = { format: read.format, notes: read.notes };
  if (!sent.store) return { ...describe(opened), ...extra, stored: false };
  if (openTheme(id) && !sent.replace) {
    throw new HttpError(409, `A theme with the id "${id}" is in the library`, {
      detail: 'Send replace: true to replace it, or another id',
    });
  }
  return { ...storeTheme(opened), ...extra, stored: true };
}
