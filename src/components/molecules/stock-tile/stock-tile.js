/**
 * One found picture as a tile: its thumbnail — shown from the provider's
 * own address, as some providers' rules demand — who made it, and the mark
 * of its licence. Clicking or focusing chooses it (the panel then says
 * what it owes); the plus, a double-click or a drag to the timeline picks
 * it. Reports with bubbling events: `stock-choose` and `stock-pick` (`{ key }`).
 * @module components/molecules/stock-tile
 */

import { define, dispatch, html } from 'hybrids';
import { beginStockDrag, endStockDrag } from '#utils/stockUi/drag.js';
import { itemKey } from '#utils/stockUi/finderModel.js';
import '#atoms/app-icon/app-icon.js';
import '#atoms/stock-mark/stock-mark.js';

/**
 * @typedef {Object} StockTileHost
 * @property {import('#utils/stock/item.js').FoundItem} item
 * @property {boolean} chosen - The result the panel's detail line is about
 * @property {string} state - Where copying it stands: '', `fetching`, `done`, `failed`, `limited`
 * @property {boolean} present - Its file is in the project already
 */

/** @typedef {StockTileHost & HTMLElement} Host */

/** What the mark on a tile that was not copied says; the panel's line says why. */
const TROUBLE = {
  failed: 'Not copied — choose it to see why',
  limited: 'Not copied yet — the provider asked to wait',
};

/** Stands in for "no picture" where the property must hold an item. */
const NO_ITEM = /** @type {any} */ ({ provider: '', id: '', title: '', creator: '', thumbUrl: '' });

/** @param {Host} host @param {string} type */
const report = (host, type) =>
  dispatch(host, type, { detail: { key: itemKey(host.item) }, bubbles: true });

/** @param {Host} host */
const handleChoose = (host) => report(host, 'stock-choose');

/** @param {Host} host @param {Event} event */
function handlePick(host, event) {
  event.stopPropagation();
  report(host, 'stock-choose');
  report(host, 'stock-pick');
}

/**
 * A drag begins: the tile is chosen too, so the panel's line about it
 * shows how the copying goes once it is dropped.
 * @param {Host} host
 * @param {DragEvent} event
 */
function handleDragStart(host, event) {
  report(host, 'stock-choose');
  beginStockDrag(event, host.item);
}

/** A thumbnail that does not load leaves the tile's ground. @param {Host} _host @param {Event} event */
function hideBroken(_host, event) {
  /** @type {HTMLElement} */ (event.target).hidden = true;
}

/**
 * Who made a picture, as a tile says it.
 * @param {import('#utils/stock/item.js').FoundItem} item
 * @returns {string}
 */
export const madeBy = (item) => (item.creator ? `by ${item.creator}` : 'creator not named');

/** @type {import('hybrids').Component<StockTileHost>} */
export default define({
  tag: 'stock-tile',
  item: { value: NO_ITEM },
  chosen: false,
  state: '',
  present: false,
  render: {
    value: ({ item, chosen, state, present }) => {
      if (!item.id) return html``;
      const name = item.title || 'Untitled picture';
      const here = present || state === 'done';
      return html`
        <div
          class="${{ 'stock-tile': true, 'stock-tile-chosen': chosen }}"
          role="option"
          tabindex="${chosen ? 0 : -1}"
          aria-selected="${chosen ? 'true' : 'false'}"
          aria-label="${`${name}, ${madeBy(item)}`}"
          title="${`${name} — ${madeBy(item)}`}"
          draggable="true"
          onclick="${handleChoose}"
          onfocus="${handleChoose}"
          ondblclick="${handlePick}"
          ondragstart="${handleDragStart}"
          ondragend="${endStockDrag}"
        >
          <span class="stock-tile-thumb">
            <img
              src="${item.thumbUrl}"
              alt=""
              loading="lazy"
              decoding="async"
              referrerpolicy="no-referrer"
              draggable="false"
              onerror="${hideBroken}"
            />
            ${state === 'fetching'
              ? html`<span class="stock-tile-busy"><span class="spinner"></span></span>`
              : html`<button
                  type="button"
                  class="stock-tile-add"
                  tabindex="-1"
                  title="Add to the timeline at the cursor"
                  aria-label="${`Add ${name} to the timeline`}"
                  onclick="${handlePick}"
                >
                  <app-icon name="plus" size="sm"></app-icon>
                </button>`}
            ${here
              ? html`<span class="stock-tile-here" title="In the project">
                  <app-icon name="check" size="sm"></app-icon>
                </span>`
              : html``}
            ${state === 'failed' || state === 'limited'
              ? html`<span class="stock-tile-here stock-tile-trouble" title="${TROUBLE[state]}">
                  <app-icon name="${state === 'failed' ? 'alert' : 'timer'}" size="sm"></app-icon>
                </span>`
              : html``}
          </span>
          <span class="stock-tile-who">${madeBy(item)}</span>
          <stock-mark license="${item.license}"></stock-mark>
        </div>
      `;
    },
    shadow: false,
  },
});
