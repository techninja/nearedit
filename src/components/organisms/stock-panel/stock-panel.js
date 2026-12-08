/**
 * Find pictures — the search of open collections inside the media bin:
 * the form (words, provider, shape, the two licence switches), the answer
 * as a grid of thumbnails that says who made each and under which licence,
 * and — for the chosen result — what it owes in plain words with the one
 * button that copies it into the project and puts it on the timeline.
 * Nothing is sent anywhere before "Search", and then only to the provider
 * that was chosen. State: `#utils/stockUi/finder.js`.
 * @module components/organisms/stock-panel
 */

import { define, html, store } from 'hybrids';
import TimelineState from '#store/TimelineState.js';
import { parseResolution } from '#utils/edl/factory.js';
import { getLibrary, onLibraryChange } from '#utils/media/library.js';
import { finderState, loadProviders } from '#utils/stockUi/finder.js';
import { itemKey } from '#utils/stockUi/finderModel.js';
import * as on from '#utils/stockUi/panelEvents.js';
import { panelBody } from '#utils/stockUi/panelStates.js';
import { searchShape, shapeChoices } from '#utils/stockUi/shape.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';
import '#molecules/stock-detail/stock-detail.js';
import '#molecules/stock-results/stock-results.js';
import '#molecules/stock-search/stock-search.js';

/** @typedef {import('#utils/stockUi/panelEvents.js').StockPanelHost} StockPanelHost */

/**
 * Hear the media list change (a picture that was just copied in), and ask
 * once who can be searched.
 * @param {StockPanelHost} host
 * @returns {() => void}
 */
function connectPanel(host) {
  loadProviders();
  return onLibraryChange(() => host.library++);
}

/** @type {import('hybrids').Component<StockPanelHost>} */
export default define({
  tag: 'stock-panel',
  state: watch(finderState),
  timeline: store(TimelineState),
  library: { value: 0, connect: connectPanel },
  render: {
    value: ({ state, timeline, library }) => {
      const present = library >= 0 ? on.presentKeys(getLibrary()) : [];
      const { width, height } = parseResolution(timeline.resolution);
      const chosen = state.items.find((item) => itemKey(item) === state.selected);
      const showing = state.asked && !['failed', 'limited'].includes(state.status);
      return html`
        <div
          class="stock-panel panel"
          onstock-change="${on.handleChange}"
          onstock-search="${on.handleSearch}"
          onstock-choose="${on.handleChoose}"
          onstock-pick="${on.handlePick}"
        >
          <div class="stock-panel-body">
            <stock-search
              providers="${state.providers}"
              provider="${state.provider}"
              query="${state.query}"
              shape="${searchShape(state.shape, timeline.resolution)}"
              shapes="${shapeChoices(timeline.resolution)}"
              shareAlike="${state.shareAlike}"
              nonCommercial="${state.nonCommercial}"
              busy="${state.status === 'searching'}"
              grab="${state.focus}"
            ></stock-search>
            ${panelBody(state, { present, ratio: `${width} / ${height}` })}
          </div>
          ${chosen && showing
            ? html`<stock-detail
                item="${chosen}"
                pick="${state.picks[state.selected] || {}}"
                now="${state.now}"
                present="${present.includes(state.selected)}"
              ></stock-detail>`
            : html``}
        </div>
      `;
    },
    shadow: false,
  },
});
