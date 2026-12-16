/**
 * Pieces of Create ▸ Generate as template functions: the note that says
 * nothing connected can make what is asked for — and that a stand-in is
 * added instead — and the one or two choices each kind has: a preset and
 * a length, or a voice and captions.
 * @module utils/generateUi/createParts
 */

import { html } from 'hybrids';
import * as on from './createEvents.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */
/** @typedef {import('./createView.js').CreateView} CreateView */
/** @typedef {import('./createEvents.js').GenerateCreateHost} GenerateCreateHost */

const LENGTH_SPEC = { min: 1, max: 30, step: 0.5, decimals: 1, unit: 's' };

/**
 * Nothing connected can make it: why, in the server's words, and what
 * happens instead. (How to get one is said once, under "What is connected".)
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
    ${view.wantsStart
      ? html`<label class="field-row">
          <span class="field-label">Start image</span>
          <input
            type="file"
            class="field-input generate-create-file"
            accept="image/*"
            onchange="${on.handleStartFile}"
          />
        </label>`
      : html``}
    ${view.kind === 'video' && view.can
      ? html`<label class="switch">
          <input type="checkbox" checked="${host.proxy}" onchange="${on.handleProxy}" />
          Generate proxy first
        </label>`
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
  const { voices, voice, available } = host.ui.connected.speech;
  return html`
    ${view.scriptNote && html`<p class="generate-create-note">${view.scriptNote}</p>`}
    ${available
      ? html`<div class="field-row generate-create-voice">
          <span class="field-label">Voice</span>
          <speech-voice
            name="voice"
            value="${host.voice}"
            voices="${voices}"
            fallback="${voice}"
            free="${!voices.length}"
          ></speech-voice>
        </div>`
      : html``}
    <label class="switch generate-create-captions">
      <input type="checkbox" checked="${host.captions}" onchange="${on.handleCaptions}" />
      Captions on
    </label>
  `;
}
