/**
 * The export dialog's credits option: a render can write what the
 * timeline owes beside its video — plain text for a description box, or
 * Markdown with links (the render job's `credits`, docs/app-spec/STOCK.md
 * § Where the credits go). The option switches itself on whenever the
 * timeline owes anything; switching it off is a person's own doing, for
 * that export. Here is what the option knows by itself; the choice of the
 * open dialog is `credits` in the export state.
 * @module utils/stockUi/exportCredits
 */

import { credits } from '#utils/stock/credits.js';
import { readStored, writeStored } from '#utils/ui/storage.js';

const STORE_KEY = 'nearedit_stock';

/** The credits files a render can write: format, what the list calls it, what it is for. */
export const CREDIT_FILES = Object.freeze([
  ['txt', '.txt', 'Plain text, for a description box'],
  ['md', '.md', 'Markdown, with links'],
]);

/**
 * @param {unknown} format
 * @returns {string} `txt` or `md`; '' for anything else (no file)
 */
export const creditsChoice = (format) =>
  CREDIT_FILES.some(([id]) => id === format) ? /** @type {string} */ (format) : '';

/** @returns {string} The format chosen last on this computer; `txt` until one was */
export const rememberedFormat = () => creditsChoice(readStored(STORE_KEY).creditsFormat) || 'txt';

/**
 * Keep the format for the next export. Switching the file off is not
 * remembered: the next export that owes credits starts with it on again.
 * @param {string} format
 */
export function rememberFormat(format) {
  if (!creditsChoice(format)) return;
  writeStored(STORE_KEY, { ...readStored(STORE_KEY), creditsFormat: format });
}

/**
 * What the dialog starts with: the file is on when the timeline owes any credit.
 * @param {any} doc - The open document
 * @returns {string} A format, or '' when nothing is owed
 */
export const startingCredits = (doc) => (credits(doc).length ? rememberedFormat() : '');

/**
 * The request of a render with the credits option in it.
 * @param {Record<string, any>} request - A render request, with its `edl` and maybe a `range`
 * @param {string} format - The choice
 * @returns {Record<string, any>} Unchanged when no file was asked for, or
 *   when the part that is rendered owes nothing — the server would warn
 */
export function withCredits(request, format) {
  const choice = creditsChoice(format);
  if (!choice || !credits(request.edl, { range: request.range }).length) return request;
  return { ...request, credits: choice };
}
