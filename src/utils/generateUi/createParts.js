/**
 * Pieces of Create ▸ Generate as template functions: the note that says
 * nothing connected can make what is asked for — and that a stand-in is
 * added instead — and the one or two choices each kind has: a preset and
 * a length, or a voice and captions.
 * @module utils/generateUi/createParts
 */

import { html } from 'hybrids';
import { SETUP_GUIDE } from './can.js';
import * as on from './createEvents.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */
/** @typedef {import('./createView.js').CreateView} CreateView */
/** @typedef {import('./createEvents.js').GenerateCreateHost} GenerateCreateHost */

const LENGTH_SPEC = { min: 1, max: 30, step: 0.5, decimals: 1, unit: 's' };

/**
 * Nothing connected can make it: why, in the server's words, and what
 * happens instead.
 * @param {CreateView} view
 * @returns {Template} Nothing when something can
 */
export function cannotNote(view) {
  if (!view.cannot) return html``;
  return html`<div class="app-callout generate-create-cannot" role="note">
    <app-icon name="info" size="sm"></app-icon>
    <div class="app-callout-body">
      <strong>${view.cannot.title}</strong>
      <span class="generate-create-reason">${view.cannot.reason}</span>
      <span>${view.cannot.then}</span>
      ${view.kind === 'speech'
        ? html`<span
            >To get a voice, run <code>npm run install-speech</code> on the machine NearEdit runs
            on.</span
          >`
        : html`<span>How to connect a generator: <code>${SETUP_GUIDE}</code>.</span>`}
    </div>
  </div>`;
}

/**
 * A preset, when there is a choice, and for a clip its length.
 * @param {CreateView} view
 * @param {GenerateCreateHost} host
 * @returns {Template}
 */
export function pictureChoices(view, host) {
  return html`
    ${view.kind === 'video'
      ? html`<field-number
            name="seconds"
            label="Length"
            value="${host.seconds}"
            slider
            spec="${LENGTH_SPEC}"
          ></field-number>
          ${view.lengthNote && html`<p class="generate-create-note">${view.lengthNote}</p>`}`
      : html``}
    ${view.presets.length
      ? html`<label class="field-row">
          <span class="field-label">Preset</span>
          <select class="field-input" aria-label="Preset" onchange="${on.handlePreset}">
            <option value="" selected="${!host.preset}">Automatic</option>
            ${view.presets.map(
              (preset) =>
                html`<option value="${preset.id}" selected="${preset.id === host.preset}">
                  ${preset.name}${preset.available ? '' : ' — not connected'}
                </option>`,
            )}
          </select>
        </label>`
      : html``}
  `;
}

/**
 * A voice to choose and hear, captions, and what the script becomes.
 * @param {CreateView} view
 * @param {GenerateCreateHost} host
 * @returns {Template}
 */
export function speechChoices(view, host) {
  const { voices } = host.ui.connected.speech;
  return html`
    ${view.scriptNote && html`<p class="generate-create-note">${view.scriptNote}</p>`}
    ${voices.length
      ? html`<div class="field-row generate-create-voice">
          <span class="field-label">Voice</span>
          <speech-voice name="voice" value="${host.voice}" voices="${voices}"></speech-voice>
        </div>`
      : html``}
    <label class="switch generate-create-captions">
      <input type="checkbox" checked="${host.captions}" onchange="${on.handleCaptions}" />
      Captions on
    </label>
  `;
}
