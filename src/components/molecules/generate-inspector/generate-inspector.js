/**
 * Inspector group "Generated" — for a selected generated clip: one honest
 * line of where it stands (a stand-in · generating, how far · ready · out
 * of date, and what changed · failed, and why) with the one thing to do
 * next, the prompt or the text, the preset or the voice, its takes as a
 * strip, and — folded away — the seed and the knobs the preset's header
 * asks to show. Nothing regenerates by itself: an edit marks the clip out
 * of date and Generate makes it. With several clips of a kind selected, a
 * shared choice (the voice, the preset) goes to all of them. The takes are
 * made by the lifecycle in `#utils/generateUi/runtime.js`; this group only
 * edits the document and shows the state.
 * @module components/molecules/generate-inspector
 */

import { define, html, store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { ensureConnected } from '#utils/generateUi/connected.js';
import { presetRow, voiceRows } from '#utils/generateUi/inspectorChoices.js';
import * as on from '#utils/generateUi/inspectorEvents.js';
import { statusRow, wordsBox } from '#utils/generateUi/inspectorParts.js';
import { settingsFold } from '#utils/generateUi/inspectorSettings.js';
import { generateView, generatedOf, staleTakeKey } from '#utils/generateUi/inspectorView.js';
import { madeFrom, takeMeta } from '#utils/generateUi/meta.js';
import { generateUi } from '#utils/generateUi/state.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';
import '#atoms/field-number/field-number.js';
import '#molecules/generate-takes/generate-takes.js';
import '#molecules/speech-voice/speech-voice.js';

/** @typedef {import('#utils/generateUi/inspectorEvents.js').GenerateInspectorHost} GenerateInspectorHost */

/**
 * The first time the group shows a generated clip, the server is asked
 * what is connected: the group says so before anybody presses Generate.
 * @param {HTMLElement} _host
 * @param {import('#utils/inspector/model.js').InspectorModel} model
 */
function askOnce(_host, model) {
  if (generatedOf(model).length) ensureConnected();
}

/**
 * What else can be made of a clip that has a take: another one with a new
 * seed, and — where a connected preset can — a clip that begins from it.
 * @param {import('#utils/generateUi/inspectorView.js').GenerateView} view
 */
function actions(view) {
  if (!view.another && !view.animate) return html``;
  const busy = view.locked || view.status.stage === 'making';
  return html`<div class="generate-inspector-actions">
    ${view.another
      ? html`<button
          type="button"
          class="btn btn-secondary generate-inspector-another"
          title="Generate once more with a new seed; this take is kept"
          disabled="${busy}"
          onclick="${on.handleAnother}"
        >
          <app-icon name="dice" size="sm"></app-icon> Another take
        </button>`
      : html``}
    ${view.animate
      ? html`<button
          type="button"
          class="btn btn-secondary generate-inspector-animate"
          data-preset="${view.animate.id}"
          title="${`Make a clip that begins from this picture, with “${view.animate.name}”`}"
          disabled="${busy}"
          onclick="${on.handleAnimate}"
        >
          <app-icon name="film" size="sm"></app-icon> Animate this picture
        </button>`
      : html``}
  </div>`;
}

/**
 * Hear the fields of the group. A native control of a preset's knob reports
 * from the element itself, a value box from inside it: listening on the
 * element hears both — and keeps them from the clip inspector around it.
 * @param {GenerateInspectorHost & HTMLElement} host
 * @returns {() => void}
 */
function listen(host) {
  const heard = (/** @type {any} */ event) => on.handleField(host, event);
  host.addEventListener('field-change', heard);
  return () => host.removeEventListener('field-change', heard);
}

/** @type {import('hybrids').Component<GenerateInspectorHost>} */
export default define({
  tag: 'generate-inspector',
  model: { value: /** @type {any} */ ({}), observe: askOnce },
  listening: { value: true, connect: listen },
  ui: watch(generateUi),
  metas: watch(takeMeta),
  project: store(ProjectState),
  render: {
    value: ({ model, ui, metas, project }) => {
      const stale = staleTakeKey(model);
      // Asked for here, answered through `metas`: what the playing take was made from.
      const from = stale ? (metas.byKey[stale] ?? madeFrom(project.projectId, stale)) : null;
      const view = generateView(model, ui, from);
      if (!view) return html``;
      const count = view.clipIds.length;
      return html`
        <div class="generate-inspector" data-kind="${view.kind}">
          <div class="field-group-title generate-inspector-head">
            <app-icon name="${view.words.icon}" size="sm"></app-icon>
            <span
              >${view.several ? `${count} generated — ${view.words.noun}` : view.words.title}</span
            >
          </div>
          ${statusRow(view)} ${view.several ? html`` : wordsBox(view)}
          ${view.kind === 'speech' ? voiceRows(view) : presetRow(view)}
          ${view.several
            ? html`<p class="generate-inspector-hint">
                What is chosen here goes to all ${count} clips. Select one to change its words and
                see its takes.
              </p>`
            : html`<generate-takes clip="${view.clip}" locked="${view.locked}"></generate-takes>`}
          ${view.several ? html`` : actions(view)} ${settingsFold(view)}
        </div>
      `;
    },
    shadow: false,
  },
});
