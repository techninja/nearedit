/**
 * The export dialog's note about generated clips: a render makes nothing —
 * a clip that is still a stand-in, or out of date, is rendered as it is —
 * so the dialog names those clips and offers to generate them first; or
 * says, in the server's words, why nothing connected can. Beside the notes
 * about web clips and cutouts, and built the same way.
 * @module utils/generateUi/exportNote
 */

import { html } from 'hybrids';
import { findClip } from '#utils/edl/query.js';
import { makerFor } from './can.js';
import { clipsWaiting } from './clipStatus.js';
import { generateWaiting } from './runtime.js';
import { isMaking } from './state.js';

/** @typedef {import('./state.js').GenerateUi} GenerateUi */

// What the dialog watches to keep the note current.
export { generateUi } from './state.js';

/** Names listed before the rest become "and n more". */
const MAX_NAMES = 3;

/** Generate everything that waits; the note follows the progress. */
const handleGenerate = () => void generateWaiting();

/**
 * @param {string[]} names
 * @returns {string} "fox, dusk and 2 more"
 */
function listed(names) {
  const more = names.length > MAX_NAMES ? ` and ${names.length - MAX_NAMES} more` : '';
  return `${names.slice(0, MAX_NAMES).join(', ')}${more}`;
}

/**
 * What the note says, as data.
 * @param {any} doc - The open document
 * @param {GenerateUi} ui
 * @returns {{ total: number, title: string, making: string, problem: string,
 *   canMake: boolean, again: boolean, action: string }} `total` 0: every
 *   generated clip plays what it describes (or there is none); `again`:
 *   nothing connected can make any of them — the button asks the server anew
 */
export function exportNoteModel(doc, ui) {
  const waiting = clipsWaiting(doc);
  const names = (/** @type {string} */ state) =>
    waiting.filter((clip) => clip.state === state).map((clip) => `“${clip.name}”`);
  const [standins, stale] = [names('standin'), names('stale')];
  const count = (
    /** @type {string[]} */ list,
    /** @type {string} */ one,
    /** @type {string} */ many,
  ) =>
    list.length
      ? `${list.length} generated ${list.length === 1 ? one : many}: ${listed(list)}.`
      : '';
  const jobs = waiting.map((clip) => ui.byClip[clip.clipId]);
  const active = jobs.filter((job) => isMaking(job));
  const [running] = active.filter((job) => job.status === 'running');
  const failed = jobs.find((job) => job?.status === 'error');
  const makers = waiting.map((clip) =>
    makerFor(ui.connected, findClip(doc, clip.clipId).clip.generate),
  );
  const blocked = ui.connected.known ? makers.find((maker) => !maker.available) : null;
  const possible = !ui.connected.known || makers.some((maker) => maker.available);
  return {
    total: waiting.length,
    title: [
      count(standins, 'clip is still a stand-in', 'clips are still stand-ins'),
      count(stale, 'clip is out of date', 'clips are out of date'),
    ]
      .filter(Boolean)
      .join(' '),
    making: active.length
      ? `Generating ${active.length === 1 ? 'it' : `${active.length} of them`} now${
          running ? ` — ${Math.round(running.progress)} %` : ''
        }…`
      : '',
    problem: failed
      ? failed.message
      : blocked
        ? `Nothing connected can make ${makers.every((maker) => !maker.available) ? 'them' : 'some of them'}: ${blocked.reason}`
        : '',
    canMake: !active.length && !ui.connected.checking,
    again: !possible,
    action: !possible
      ? 'Check again'
      : waiting.length === 1
        ? 'Generate it first'
        : 'Generate them first',
  };
}

/**
 * @param {any} doc - The open document
 * @param {GenerateUi} ui
 * @returns {import('hybrids').UpdateFunctionWithMethods<any>} Nothing when
 *   every generated clip plays what it describes
 */
export function generateExportNote(doc, ui) {
  const note = exportNoteModel(doc, ui);
  if (!note.total) return html``;
  return html`<div class="app-callout export-dialog-generate" role="status">
    <app-icon name="alert" size="sm"></app-icon>
    <div class="app-callout-body">
      <strong>${note.title}</strong>
      <span
        >A render generates nothing: these clips would render as they are now — the stand-in, or the
        earlier take.</span
      >
      ${note.problem ? html`<span class="error-message">${note.problem}</span>` : html``}
      ${note.making
        ? html`<span><span class="spinner"></span> ${note.making}</span>`
        : html`<span>
            <button
              type="button"
              class="btn btn-secondary export-dialog-generate-first"
              disabled="${!note.canMake}"
              onclick="${handleGenerate}"
            >
              <app-icon name="${note.again ? 'refresh' : 'sparkle'}" size="sm"></app-icon>
              ${note.action}
            </button>
          </span>`}
    </div>
  </div>`;
}
