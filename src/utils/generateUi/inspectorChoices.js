/**
 * The choices of the inspector's "Generated" group as template functions:
 * the preset of a picture or a clip, and the voice and speed of narration.
 * What a power user turns is folded away (`inspectorSettings.js`).
 * @module utils/generateUi/inspectorChoices
 */

import { html } from 'hybrids';
import { handleCommitInput } from '#utils/inspector/fieldEvents.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */
/** @typedef {import('./inspectorView.js').GenerateView} GenerateView */

const SPEED_SPEC = { min: 0.5, max: 2, step: 0.05, decimals: 2, unit: '×' };

/**
 * Which preset makes the clip: the server's choice, or one by name. A
 * preset that cannot be used is listed with why.
 * @param {GenerateView} view
 * @returns {Template}
 */
export function presetRow(view) {
  const { presets, maker, locked } = view;
  const chosen = view.clip.generate.preset || '';
  if (!presets.length && !chosen) return html``;
  const auto = !chosen && maker.preset ? `Automatic — ${maker.preset.name}` : 'Automatic';
  const known = !chosen || presets.some((preset) => preset.id === chosen);
  const note = maker.preset?.note || '';
  return html`<label class="field-row" title="${note}">
    <span class="field-label">Preset</span>
    <select
      class="field-input"
      data-name="generate.preset"
      aria-label="Preset"
      disabled="${locked}"
      onchange="${handleCommitInput}"
    >
      <option value="" selected="${!chosen}">${auto}</option>
      ${known ? html`` : html`<option value="${chosen}" selected>${chosen} — not here</option>`}
      ${presets.map(
        (preset) =>
          html`<option value="${preset.id}" selected="${preset.id === chosen}">
            ${preset.name}${preset.available ? '' : ' — not connected'}
          </option>`,
      )}
    </select>
  </label>`;
}

/**
 * The voice (with a sample to hear) and how fast it speaks.
 * @param {GenerateView} view
 * @returns {Template}
 */
export function voiceRows(view) {
  const { voice, speed } = view.clip.generate;
  return html`
    <div class="field-row generate-inspector-voice">
      <span class="field-label">Voice</span>
      <speech-voice
        name="generate.voice"
        value="${voice}"
        voices="${view.speech.voices}"
        fallback="${view.speech.voice}"
        free="${view.speech.available && !view.speech.voices.length}"
        disabled="${view.locked}"
      ></speech-voice>
    </div>
    <field-number
      name="generate.speed"
      label="Speed"
      value="${speed}"
      slider
      disabled="${view.locked}"
      spec="${SPEED_SPEC}"
    ></field-number>
  `;
}
