/**
 * Storing a theme in the library. A theme is written only when it has no
 * error — contrast below AA is a warning in anyone's theme, and is
 * answered with it. Contract: docs/app-spec/THEMES.md § Routes.
 * @module api/themes/write
 */

import { isPlainObject } from '#utils/edl/jsonBag.js';
import { builtinTheme } from '#utils/theme/builtin/index.js';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { printTokens } from '#utils/theme/tokens/print.js';
import { fieldProblems, idProblem } from '#utils/theme/validate.js';
import { HttpError } from '../lib/httpErrors.js';
import { InvalidTheme, hasErrors, invalid } from './errors.js';
import { libraryIds, writeThemeFile } from './files.js';
import { describe, getTheme, openTheme, openTokens } from './library.js';
import { MAX_THEMES, MAX_THEME_BYTES } from './limits.js';

/** @typedef {import('./library.js').Opened} Opened */

const tooLarge = () => new HttpError(413, `A theme may be at most ${MAX_THEME_BYTES / 1024} KB`);

/**
 * @param {string} id
 * @param {unknown} body - `{ theme }` (the plain form) or `{ tokens }` (a Design Tokens document)
 * @returns {Opened} The theme the body would be
 * @throws {InvalidTheme} 422 when the body holds neither
 */
function candidate(id, body) {
  const { theme, tokens } = isPlainObject(body) ? /** @type {Record<string, any>} */ (body) : {};
  if (isPlainObject(tokens)) return openTokens(id, tokens);
  if (!isPlainObject(theme))
    throw invalid('', 'needs a theme, or tokens: a Design Tokens document');
  // The plain form is checked as it was sent: what the model drops is said, not hidden.
  const sent = { ...theme, id };
  const opened = openTokens(id, toDesignTokens(normalizeTheme(sent, id)));
  return { ...opened, problems: fieldProblems(sent) };
}

/**
 * Validate a candidate against the library and store it.
 * @param {Opened} opened
 * @returns {ReturnType<typeof describe>} As `GET /themes/:id`, with the warnings
 * @throws {InvalidTheme} 422 when it has an error — nothing is written
 * @throws {HttpError} 409 for a full library, 413 for a theme that is too large
 */
export function storeTheme(opened) {
  const { id } = opened;
  // The themes it extends see the candidate in its own place, so a loop through it shows.
  const find = (/** @type {string} */ other) => (other === id ? opened : openTheme(other))?.written;
  const described = describe(opened, find);
  if (hasErrors(described.problems)) throw new InvalidTheme(described.problems);
  if (!openTheme(id) && libraryIds().length >= MAX_THEMES) {
    throw new HttpError(409, `The library holds at most ${MAX_THEMES} themes`);
  }
  writeThemeFile(id, printTokens(opened.tokens));
  return { ...getTheme(id), problems: described.problems };
}

/**
 * Create or replace a theme of the library.
 * @param {string} id
 * @param {unknown} body - `{ theme }` or `{ tokens }`
 * @returns {ReturnType<typeof describe>}
 * @throws {HttpError} 403 for a built-in theme, 409, 413, 422 (`InvalidTheme`)
 */
export function putTheme(id, body) {
  if (builtinTheme(id)) {
    const detail = 'Write a theme of your own that extends it';
    throw new HttpError(403, 'Built-in themes cannot be changed', { detail });
  }
  if (idProblem(id)) throw invalid('id', idProblem(id));
  if (Buffer.byteLength(JSON.stringify(body) ?? '') > MAX_THEME_BYTES) throw tooLarge();
  return storeTheme(candidate(id, body));
}
