/**
 * The export dialog's credits option: whether a render also writes what
 * the timeline owes beside its video — as plain text or as Markdown — and
 * the plain statement of what the licences ask for: how many sources must
 * be credited, which are share alike or non-commercial. Without a credit
 * on the timeline the choice is shown, not offered. Sits inside
 * `<export-options>` and reports like it: `fieldchange` with
 * `detail: { key: 'credits', value }` — '', `txt` or `md`.
 * @module components/molecules/stock-credits-option
 */

import { define, dispatch, html } from 'hybrids';
import { liveDoc } from '#utils/editor/liveDoc.js';
import { credits, creditsStatement } from '#utils/stock/credits.js';
import { CREDIT_FILES, creditsChoice, rememberedFormat } from '#utils/stockUi/exportCredits.js';

/**
 * @typedef {Object} StockCreditsOptionHost
 * @property {string} credits - The credits file chosen: '', `txt` or `md`
 * @property {any} doc - The open document: what it owes
 */

/** @typedef {StockCreditsOptionHost & HTMLElement} Host */

/** @param {Host} host @param {string} value */
const report = (host, value) =>
  dispatch(host, 'fieldchange', { detail: { key: 'credits', value }, bubbles: true });

/** The switch: on takes the format used last. @param {Host} host @param {Event} event */
function handleSwitch(host, event) {
  event.stopPropagation();
  report(host, /** @type {HTMLInputElement} */ (event.target).checked ? rememberedFormat() : '');
}

/** A format was chosen. @param {Host} host @param {Event} event */
function handleFormat(host, event) {
  event.stopPropagation();
  report(host, creditsChoice(/** @type {HTMLInputElement} */ (event.target).value));
}

/** @type {import('hybrids').Component<StockCreditsOptionHost>} */
export default define({
  tag: 'stock-credits-option',
  credits: '',
  doc: liveDoc(),
  render: {
    value: ({ credits: chosen, doc }) => {
      const owed = credits(doc);
      const on = owed.length > 0 && Boolean(creditsChoice(chosen));
      return html`
        <fieldset class="export-options-group stock-credits-option">
          <legend>Credits</legend>
          <label class="export-options-choice ${owed.length ? '' : 'export-options-off'}">
            <input
              type="checkbox"
              name="creditsFile"
              checked="${on}"
              disabled="${!owed.length}"
              onchange="${handleSwitch}"
            />
            <span>
              <strong>Write a credits file</strong>
              <span class="export-options-hint">
                ${owed.length
                  ? 'What the timeline owes, saved beside the video under the same name.'
                  : 'No clip on the timeline carries a credit — there is nothing to write.'}
              </span>
            </span>
          </label>
          <div class="export-options-row" onchange="${handleFormat}">
            ${CREDIT_FILES.map(
              ([value, label, hint]) => html`
                <label class="export-options-choice ${on ? '' : 'export-options-off'}">
                  <input
                    type="radio"
                    name="creditsFormat"
                    value="${value}"
                    checked="${on && value === chosen}"
                    disabled="${!on}"
                  />
                  <span>
                    <strong>${label}</strong>
                    <span class="export-options-hint">${hint}</span>
                  </span>
                </label>
              `,
            )}
          </div>
          ${owed.length
            ? html`<ul class="stock-credits-statement" role="status">
                ${creditsStatement(owed).map((line) => html`<li>${line}</li>`)}
              </ul>`
            : html``}
        </fieldset>
      `;
    },
    shadow: false,
  },
});
