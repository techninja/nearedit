/**
 * What the media bin shows of a file that says where it came from (a found
 * picture, or a source written by hand — docs/app-spec/STOCK.md § In the
 * project): a mark on its row, and in the quick look who made it, under
 * which licence, and the page it is from.
 * @module utils/media/sourceParts
 */

import { html } from 'hybrids';
import { creditFromSource } from '#utils/stock/credit.js';
import { creditLine } from '#utils/stock/creditLine.js';
import { providerName } from '#utils/stockUi/providers.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */

/**
 * The credit a file asks for, as one line.
 * @param {any} source - `item.source`
 * @returns {string} '' when the file names no source
 */
export function sourceLine(source) {
  const credit = creditFromSource(source);
  return credit ? creditLine(credit) : '';
}

/**
 * The mark on a row: where the file is from. Its clips carry the credit.
 * @param {{ source?: any }} item
 * @returns {Template} Nothing for a file without a source
 */
export function sourceMark(item) {
  const line = sourceLine(item.source);
  if (!line) return html``;
  return html`<span
    class="chip media-row-source"
    title="${`${line} — clips made from this file carry the credit`}"
    >${providerName(item.source.provider) || 'credit'}</span
  >`;
}

/**
 * The source of a file in the quick look.
 * @param {any} source - `item.source`
 * @returns {Template} Nothing for a file without a source
 */
export function sourceBlock(source) {
  const credit = creditFromSource(source);
  if (!credit) return html``;
  const from = providerName(credit.provider);
  return html`<div class="media-details-source">
    <span class="media-details-source-head">
      <strong>Source</strong>
      ${credit.license ? html`<stock-mark license="${credit.license}"></stock-mark>` : html``}
    </span>
    <span>
      ${credit.title ? `“${credit.title}”` : 'Untitled'}${credit.creator
        ? ` by ${credit.creator}`
        : ''}${from ? ` · found on ${from}` : ''}
    </span>
    ${credit.url
      ? html`<a href="${credit.url}" target="_blank" rel="noopener noreferrer">${credit.url}</a>`
      : html``}
    <span class="media-details-source-note">
      Clips made from this file carry the credit; it goes into the credits at export.
    </span>
  </div>`;
}
