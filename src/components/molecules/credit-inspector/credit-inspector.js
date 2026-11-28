/**
 * Inspector group "Credit" — what the selected clips owe for what they
 * show or play: title, creator, source and licence, with the links, as
 * fields that can be changed, emptied and written by hand for anything (a
 * friend's photograph, licensed music). A plain line says whether the
 * licence makes the credit a must. A found picture brings its credit with
 * it; "Remove" takes one away, and a clip whose file names a source can
 * have its credit put back. Leaving a field is one undo step.
 * @module components/molecules/credit-inspector
 */

import { define, html } from 'hybrids';
import { onLibraryChange } from '#utils/media/library.js';
import * as on from '#utils/stockUi/creditEvents.js';
import { CREDIT_ROWS } from '#utils/stockUi/creditForm.js';
import { creditField, licenseList, standingLines } from '#utils/stockUi/creditParts.js';
import '#atoms/app-icon/app-icon.js';

/** @typedef {import('#utils/stockUi/creditEvents.js').CreditInspectorHost} CreditInspectorHost */

/** @type {import('hybrids').Component<CreditInspectorHost>} */
export default define({
  tag: 'credit-inspector',
  model: { value: /** @type {any} */ ({}) },
  // A file that just arrived may name the source a clip's credit can be put back from.
  library: {
    value: 0,
    connect: (host) => onLibraryChange(() => host.library++),
  },
  more: false,
  render: {
    value: (host) => {
      const subject = host.library >= 0 && on.subjectOf(host);
      if (!subject) return html``;
      const locked = Boolean(host.model.locked);
      const rows = CREDIT_ROWS.filter((row) => !row.more || host.more);
      return html`
        <details class="inspector-section credit-inspector" open="${subject.credited > 0}">
          <summary class="field-group-title">
            <span>Credit</span>
            <span class="chip credit-inspector-mark" data-tone="${subject.mark?.tone || 'none'}">
              ${subject.mark?.text || (subject.credited ? 'mixed' : 'none')}
            </span>
          </summary>
          ${rows.map((row) => creditField(row, subject, locked))} ${licenseList()}
          ${standingLines(subject)}
          <div class="credit-inspector-actions">
            <button
              type="button"
              class="btn btn-ghost credit-inspector-more"
              aria-expanded="${host.more ? 'true' : 'false'}"
              onclick="${on.handleMore}"
            >
              <app-icon name="${host.more ? 'chevron-up' : 'chevron-down'}" size="sm"></app-icon>
              ${host.more ? 'Less' : 'More'}
            </button>
            ${subject.restorable.length
              ? html`<button
                  type="button"
                  class="btn btn-secondary credit-inspector-restore"
                  title="Give the clip the credit its file asks for"
                  disabled="${locked}"
                  onclick="${on.handleRestore}"
                >
                  <app-icon name="undo" size="sm"></app-icon> Put the credit back
                </button>`
              : html``}
            ${subject.credited
              ? html`<button
                  type="button"
                  class="btn btn-ghost credit-inspector-remove"
                  title="The clip then owes nothing: it leaves the credits file and the credits card"
                  disabled="${locked}"
                  onclick="${on.handleRemove}"
                >
                  <app-icon name="trash" size="sm"></app-icon> Remove
                </button>`
              : html``}
          </div>
        </details>
      `;
    },
    shadow: false,
  },
});
