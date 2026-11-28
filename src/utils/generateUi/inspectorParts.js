/**
 * The inspector's "Generated" group as template functions: the line that
 * says where the clip stands with its one button, the progress of a
 * generation, why nothing can make it (in the server's words, with where
 * to read on), and the box of words. `<generate-inspector>` puts them
 * together with the choices (`inspectorChoices.js`) and the takes.
 * @module utils/generateUi/inspectorParts
 */

import { html } from 'hybrids';
import { SETUP_GUIDE } from './can.js';
import * as on from './inspectorEvents.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */
/** @typedef {import('./inspectorView.js').GenerateView} GenerateView */

/**
 * The button beside the status line: generate, cancel — or, when nothing
 * connected can make the clip, ask the server to look again.
 * @param {GenerateView} view
 * @returns {Template}
 */
function statusButton(view) {
  const { status, waiting, several, locked } = view;
  if (status.action === 'cancel')
    return html`<button
      type="button"
      class="btn btn-secondary generate-inspector-cancel"
      onclick="${on.handleCancel}"
    >
      Cancel
    </button>`;
  if (!status.can)
    return html`<button
      type="button"
      class="btn btn-secondary generate-inspector-check"
      disabled="${view.checking}"
      onclick="${on.handleCheck}"
    >
      <app-icon name="refresh" size="sm"></app-icon>
      ${view.checking ? 'Checking…' : 'Check again'}
    </button>`;
  if (!waiting.length) return html``;
  const label = several ? `Generate ${waiting.length}` : status.button || 'Generate';
  return html`<button
    type="button"
    class="btn btn-primary generate-inspector-go"
    title="Generate what this clip describes (Ctrl + Enter in the box)"
    disabled="${locked}"
    onclick="${on.handleGenerate}"
  >
    <app-icon name="sparkle" size="sm"></app-icon> ${label}
  </button>`;
}

/**
 * Where the clip stands. Not a live region: the percentage changes several
 * times a second (`<generate-watch>` tells screen readers when a
 * generation starts, ends or fails).
 * @param {GenerateView} view
 * @returns {Template}
 */
export function statusRow(view) {
  const { status, words } = view;
  const making = status.stage === 'making';
  return html`
    <div class="generate-inspector-status" data-stage="${status.stage}">
      <span class="generate-inspector-text">${status.text}</span>
      ${statusButton(view)}
    </div>
    ${making
      ? html`<div
          class="progress generate-inspector-progress"
          data-counted="${String(status.counted)}"
          role="progressbar"
          aria-label="${`Generating the ${words.noun}`}"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow="${status.counted ? Math.round(status.progress) : false}"
        >
          <div
            class="progress-bar"
            style="${{ width: status.counted ? `${status.progress}%` : '' }}"
          ></div>
        </div>`
      : html``}
    ${status.why ? whyNote(view) : html``}
  `;
}

/**
 * Why nothing connected can make the clip, and what to do about it.
 * @param {GenerateView} view
 * @returns {Template}
 */
function whyNote({ status, kind }) {
  return html`<p class="generate-inspector-why">
    <span class="generate-inspector-reason">${status.why}</span>
    ${kind === 'speech'
      ? html`<span>Run <code>npm run install-speech</code> on the machine NearEdit runs on.</span>`
      : html`<span>How to connect a generator: <code>${SETUP_GUIDE}</code>.</span>`}
    <span>Until then the clip plays its stand-in: place it, time it, cut around it.</span>
  </p>`;
}

/**
 * The words a person writes: the prompt of a picture or a clip, the text
 * of narration. Taken when the box loses the keyboard — one undo step.
 * @param {GenerateView} view
 * @returns {Template}
 */
export function wordsBox(view) {
  const speech = view.kind === 'speech';
  const field = speech ? 'text' : 'prompt';
  const label = speech ? 'What is said' : 'Prompt';
  return html`<label class="generate-inspector-words">
    <span class="field-label">${label}</span>
    <textarea
      class="field-input"
      rows="${speech ? 4 : 3}"
      data-name="${`generate.${field}`}"
      aria-label="${label}"
      spellcheck="${speech}"
      value="${view.clip.generate[field] || ''}"
      disabled="${view.locked}"
      onchange="${on.handleWords}"
      onkeydown="${on.handleWordKeys}"
    ></textarea>
  </label>`;
}
