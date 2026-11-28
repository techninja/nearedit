/**
 * The choices of the inspector's "Generated" group as template functions:
 * the preset of a picture or a clip, the voice and speed of narration, and
 * — folded away until somebody wants them — what to avoid, the knobs the
 * preset's header asks to show, the seed, and a start picture.
 * @module utils/generateUi/inspectorChoices
 */

import { html } from 'hybrids';
import { MAX_SEED } from '#utils/generate/index.js';
import { handleCommitInput } from '#utils/inspector/fieldEvents.js';
import { imageChoices } from '#utils/inspector/imageChoices.js';
import { paramFields } from '#utils/inspector/paramFields.js';
import * as on from './inspectorEvents.js';

/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */
/** @typedef {import('./inspectorView.js').GenerateView} GenerateView */

const SEED_SPEC = { min: 0, max: MAX_SEED, step: 1, decimals: 0 };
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

/**
 * A picture to begin from, for a preset that takes one: a still of the project.
 * @param {GenerateView} view
 * @returns {Template}
 */
function startRow(view) {
  const start = view.clip.generate.start || '';
  const stills = imageChoices();
  const listed = !start || stills.some((still) => still.path === start);
  return html`<label class="field-row">
    <span class="field-label">Start picture</span>
    <select
      class="field-input"
      data-name="generate.start"
      aria-label="Start picture"
      disabled="${view.locked}"
      onchange="${handleCommitInput}"
    >
      <option value="" selected="${!start}">None — from the prompt alone</option>
      ${listed
        ? html``
        : html`<option value="${start}" selected>${start.split(/[\\/]/).pop()}</option>`}
      ${stills.map(
        (still) =>
          html`<option value="${still.path}" selected="${still.path === start}">
            ${still.name}
          </option>`,
      )}
    </select>
  </label>`;
}

/**
 * What a power user turns: folded away, and remembered open.
 * @param {GenerateView} view
 * @returns {Template} Nothing for narration, which has no more to set
 */
export function settingsFold(view) {
  if (view.kind === 'speech') return html``;
  const { negative, seed } = view.clip.generate;
  const context = { clips: [], time: 0, fps: 30, locked: view.locked };
  return html`<details class="generate-inspector-more">
    <summary>Settings</summary>
    ${view.several
      ? html``
      : html`<div class="field-row generate-inspector-seed">
          <field-number
            name="generate.seed"
            label="Seed"
            value="${seed}"
            disabled="${view.locked}"
            spec="${SEED_SPEC}"
          ></field-number>
          <button
            type="button"
            class="icon-btn"
            aria-label="Another seed"
            title="Another seed — the clip is then out of date until it is generated"
            disabled="${view.locked}"
            onclick="${on.handleRoll}"
          >
            <app-icon name="dice" size="sm"></app-icon>
          </button>
        </div>`}
    <label class="field-row">
      <span class="field-label" title="What should not be in it">Avoid</span>
      <input
        class="field-input"
        type="text"
        data-name="generate.negative"
        aria-label="What should not be in it"
        value="${negative || ''}"
        disabled="${view.locked}"
        onchange="${on.handleWords}"
        onkeydown="${on.handleWordKeys}"
      />
    </label>
    ${view.start && !view.several ? startRow(view) : html``} ${paramFields(view.controls, context)}
  </details>`;
}
