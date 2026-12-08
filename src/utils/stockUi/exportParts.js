/**
 * What the export dialog shows about credits besides the option itself:
 * before a render, a note when a credit that is a must would go missing —
 * no credits file, no credits card — or when the credits card no longer
 * says what the timeline owes; after it, the credits file that was written
 * beside the video, to download or to copy into a description box.
 * NearEdit never refuses an export over a licence; it makes it hard to forget.
 * @module utils/stockUi/exportParts
 */

import { html } from 'hybrids';
import { credits } from '#utils/stock/credits.js';
import { refreshPlan, setExportOption } from '#utils/ui/exportController.js';
import { showToast } from '#utils/ui/toast.js';
import { cardInfo, placeCreditsCard } from './creditsCard.js';
import { rememberedFormat } from './exportCredits.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */

/**
 * What the note says, as data.
 * @param {any} doc - The open document
 * @param {string} format - The credits file chosen: '', `txt` or `md`
 * @param {import('./creditsCard.js').CardInfo} [card]
 * @returns {{ kind: ''|'stale'|'missing', title: string, text: string, action: string }}
 *   `kind` '': nothing to say
 */
export function exportNoteModel(doc, format, card = cardInfo(doc)) {
  const must = credits(doc).filter((entry) => entry.required).length;
  if (card.stale)
    return {
      ...{ kind: 'stale', title: 'The credits card is out of date' },
      text: 'It no longer lists what the timeline owes: the video would end on the wrong credits.',
      action: 'Update the credits card',
    };
  if (must && !format && !card.cards)
    return {
      kind: 'missing',
      title: `${must} ${must === 1 ? 'source has' : 'sources have'} to be credited, and this export gives no credit`,
      text: 'No credits file is written and the timeline has no credits card. Without them the credit is yours to give where the video is published.',
      action: 'Write a credits file',
    };
  return { kind: '', title: '', text: '', action: '' };
}

/** "Update the credits card": one undo step; the timeline may be longer or shorter after it. */
function handleUpdate() {
  placeCreditsCard();
  refreshPlan();
}

/** "Write a credits file": the option goes on, in the format used last. */
const handleSwitchOn = () => setExportOption('credits', rememberedFormat());

/**
 * The note above the export options.
 * @param {any} doc - The open document
 * @param {string} format - The credits file chosen
 * @returns {Template} Nothing when no credit would go missing
 */
export function creditsExportNote(doc, format) {
  const note = exportNoteModel(doc, format);
  if (!note.kind) return html``;
  return html`<div class="app-callout export-dialog-credits" data-kind="${note.kind}" role="status">
    <app-icon name="alert" size="sm"></app-icon>
    <div class="app-callout-body">
      <strong>${note.title}</strong>
      <span>${note.text}</span>
      <span>
        <button
          type="button"
          class="btn btn-secondary"
          onclick="${note.kind === 'stale' ? handleUpdate : handleSwitchOn}"
        >
          ${note.action}
        </button>
      </span>
    </div>
  </div>`;
}

/** Copy the credits file's text, ready to paste under a video. @param {HTMLElement} _host @param {Event} event */
async function handleCopy(_host, event) {
  const { url } = /** @type {HTMLElement} */ (event.currentTarget).dataset;
  try {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(`The file could not be read (${answer.status})`);
    await navigator.clipboard.writeText(await answer.text());
    showToast({ title: 'Credits copied', detail: 'Paste them where the video is published.' });
  } catch (err) {
    showToast({ kind: 'error', title: 'The credits could not be copied', detail: err.message });
  }
}

/**
 * The credits file of a finished render.
 * @param {any} result - Result of a render job, or null while there is none
 * @returns {Template} Nothing when the render wrote no credits file
 */
export function creditsResult(result) {
  if (!result?.creditsUrl) return html``;
  return html`<div class="export-dialog-subtitles export-dialog-credits-file">
    <p class="export-dialog-subtitle-file">
      <app-icon name="file-text" size="sm"></app-icon>
      <span>Credits saved beside it:</span>
      <strong class="export-dialog-file">${result.credits}</strong>
      <a class="btn btn-secondary" href="${`${result.creditsUrl}?download`}" download>
        <app-icon name="export" size="sm"></app-icon> Download credits
      </a>
      <button
        type="button"
        class="btn btn-ghost export-dialog-copy"
        title="Copy the credits, to paste where the video is published"
        data-url="${result.creditsUrl}"
        onclick="${handleCopy}"
      >
        <app-icon name="copy" size="sm"></app-icon> Copy
      </button>
    </p>
  </div>`;
}
