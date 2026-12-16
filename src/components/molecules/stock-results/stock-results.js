/**
 * The pictures a search found, as a grid of tiles that wraps to the
 * panel's width. One tile is chosen at a time; the arrow keys move from
 * tile to tile (down and up by the rows as they lie), Home and End jump,
 * Enter picks the chosen one. The tiles report `stock-choose` and
 * `stock-pick` themselves; Enter makes the grid report `stock-pick` too.
 * @module components/molecules/stock-results
 */

import { define, dispatch, html } from 'hybrids';
import { itemKey } from '#utils/stockUi/finderModel.js';
import { columnsOf, stepIndex } from '#utils/stockUi/gridKeys.js';
import '#molecules/stock-tile/stock-tile.js';

/**
 * @typedef {Object} StockResultsHost
 * @property {import('#utils/stock/item.js').FoundItem[]} items
 * @property {string} chosen - Key of the chosen result
 * @property {Record<string, import('#utils/stockUi/finderModel.js').PickState>} picks
 * @property {string[]} present - Keys of the results whose file is in the project
 * @property {string} ratio - The thumbnails' proportions, as CSS: `16 / 9`
 */

/** @typedef {StockResultsHost & HTMLElement} Host */

/**
 * Keys on the grid.
 * @param {Host} host
 * @param {KeyboardEvent} event
 */
function handleKeydown(host, event) {
  const tiles = /** @type {HTMLElement[]} */ ([...host.querySelectorAll('.stock-tile')]);
  const index = host.items.findIndex((item) => itemKey(item) === host.chosen);
  if (event.key === 'Enter' && index >= 0) {
    dispatch(host, 'stock-pick', { detail: { key: host.chosen }, bubbles: true });
  } else {
    const columns = columnsOf(tiles.map((tile) => ({ top: tile.offsetTop })));
    const next = stepIndex(index, event.key, tiles.length, columns);
    // Keys that are not the grid's go on to the editor's shortcuts.
    if (next === index && !/^(Arrow|Home$|End$)/.test(event.key)) return;
    // Focusing a tile chooses it (`stock-choose`).
    tiles[next]?.focus();
    tiles[next]?.scrollIntoView({ block: 'nearest' });
  }
  event.preventDefault();
  event.stopPropagation();
}

/** @type {import('hybrids').Component<StockResultsHost>} */
export default define({
  tag: 'stock-results',
  items: { value: [] },
  chosen: '',
  picks: { value: {} },
  present: { value: [] },
  ratio: '16 / 9',
  render: {
    value: ({ items, chosen, picks, present, ratio }) => html`
      <div
        class="stock-results"
        role="listbox"
        aria-label="Pictures found"
        style="${{ '--stock-tile-ratio': ratio }}"
        onkeydown="${handleKeydown}"
      >
        ${items.map((item) => {
          const key = itemKey(item);
          return html`<stock-tile
            item="${item}"
            chosen="${key === chosen}"
            state="${picks[key]?.status || ''}"
            present="${present.includes(key)}"
          ></stock-tile>`.key(key);
        })}
      </div>
    `,
    shadow: false,
  },
});
