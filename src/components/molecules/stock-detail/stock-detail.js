/**
 * What the chosen result is and what it owes, in plain words — its title,
 * who made it (with their page), its size, its source page, the mark of
 * its licence with the sentence of what that licence asks for — and the
 * one button that puts it on the timeline. While the picture is copied the
 * button gives way to a progress line; a provider that asks to slow down
 * is a message with a countdown, a failure says why and offers to try
 * again. Reports `stock-pick` (`{ key }`), bubbling.
 * @module components/molecules/stock-detail
 */

import { define, dispatch, html } from 'hybrids';
import { limitedLine, waitSeconds } from '#utils/stockUi/finderLines.js';
import { itemKey } from '#utils/stockUi/finderModel.js';
import { licenseMark } from '#utils/stockUi/licenseMarks.js';
import '#atoms/app-icon/app-icon.js';
import '#atoms/stock-mark/stock-mark.js';

/**
 * @typedef {Object} StockDetailHost
 * @property {import('#utils/stock/item.js').FoundItem} item
 * @property {import('#utils/stockUi/finderModel.js').PickState} pick - `{}` while it was not picked
 * @property {number} now - The clock a countdown is read against, ms
 * @property {boolean} present - Its file is in the project already
 * @property {boolean} more - A short panel shows only the title: this opens the rest
 */

/** @typedef {StockDetailHost & HTMLElement} Host */

const NO_ITEM = /** @type {any} */ ({ provider: '', id: '' });

/** @param {Host} host */
function handlePick(host) {
  dispatch(host, 'stock-pick', { detail: { key: itemKey(host.item) }, bubbles: true });
}

/** @param {Host} host */
const handleMore = (host) => (host.more = !host.more);

/** @param {string} href @param {string} text @param {string} [title] */
const outside = (href, text, title = '') =>
  html`<a href="${href}" target="_blank" rel="noopener noreferrer" title="${title}">${text}</a>`;

/**
 * Where copying the picture stands.
 * @param {StockDetailHost} host
 */
function standing({ pick, now }) {
  if (pick.status === 'fetching')
    return html`<div class="stock-detail-state" data-state="fetching" role="status">
      <div class="progress stock-detail-progress"><div class="progress-bar"></div></div>
      <span>${pick.message} A large picture can take a minute.</span>
    </div>`;
  if (pick.status === 'limited')
    return html`<p class="stock-detail-state" data-state="limited" role="status">
      <app-icon name="timer" size="sm"></app-icon>
      <span>${limitedLine(pick.message, pick.retryAt || 0, now)}</span>
    </p>`;
  if (pick.status === 'failed')
    return html`<p class="stock-detail-state error-message" data-state="failed" role="alert">
      ${pick.message}
    </p>`;
  if (pick.status === 'done')
    return html`<p class="stock-detail-state success-message" data-state="done" role="status">
      <app-icon name="check" size="sm"></app-icon> <span>${pick.message}</span>
    </p>`;
  return html``;
}

/** @type {import('hybrids').Component<StockDetailHost>} */
export default define({
  tag: 'stock-detail',
  item: { value: NO_ITEM },
  pick: { value: /** @type {any} */ ({}) },
  now: 0,
  present: false,
  more: false,
  render: {
    value: (host) => {
      const { item, pick, now, present, more } = host;
      if (!item.id) return html``;
      const mark = licenseMark(item.license);
      const waiting = pick.status === 'limited' && waitSeconds(pick.retryAt || 0, now) > 0;
      const size = item.width && item.height ? `${item.width} × ${item.height}` : '';
      return html`
        <div class="stock-detail" data-more="${more ? 'yes' : 'no'}">
          <div class="stock-detail-head">
            <strong class="stock-detail-title" title="${item.title}">
              ${item.title || 'Untitled picture'}
            </strong>
            <button
              type="button"
              class="icon-btn stock-detail-more"
              title="Who made it, and what its licence asks for"
              aria-label="Who made it, and what its licence asks for"
              aria-expanded="${more ? 'true' : 'false'}"
              onclick="${handleMore}"
            >
              <app-icon name="info" size="sm"></app-icon>
            </button>
            <button
              type="button"
              class="btn btn-primary stock-detail-add"
              title="Copy it into the project and put it at the cursor, above the picture"
              disabled="${pick.status === 'fetching' || waiting}"
              onclick="${handlePick}"
            >
              <app-icon name="plus" size="sm"></app-icon>
              ${pick.status === 'failed'
                ? 'Try again'
                : pick.status === 'done'
                  ? 'Add again'
                  : 'Add'}
            </button>
          </div>
          <div class="stock-detail-about">
            <p class="stock-detail-facts">
              ${item.creator
                ? html`by ${item.creatorUrl ? outside(item.creatorUrl, item.creator) : item.creator}`
                : 'Creator not named'}
              ${size ? html` · ${size}` : html``}
              ${item.pageUrl
                ? html` ·
                  ${outside(
                    item.pageUrl,
                    'Source page',
                    'Where the picture is shown with its licence',
                  )}`
                : html``}
              ${present ? html` · <span class="stock-detail-here">in the project</span>` : html``}
            </p>
            <p class="stock-detail-terms">
              <stock-mark license="${item.license}"></stock-mark>
              <span>
                ${mark.sentence}
                ${item.licenseUrl || mark.url
                  ? outside(item.licenseUrl || mark.url, 'Terms')
                  : html``}
              </span>
            </p>
          </div>
          ${standing(host)}
        </div>
      `;
    },
    shadow: false,
  },
});
