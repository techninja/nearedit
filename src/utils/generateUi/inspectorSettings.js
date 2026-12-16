/**
 * The settings of the inspector's "Generated" group, folded away until
 * somebody wants them: the seed with a way to roll another, what to
 * avoid, a start picture where the preset takes one, and the knobs the
 * preset's header asks to show — generated like the parameters of an effect.
 * @module utils/generateUi/inspectorSettings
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
