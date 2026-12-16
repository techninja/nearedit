/**
 * Generate section of the Create tab — three things to ask for: a
 * picture, a clip, narration. Each is a box of words and one or two
 * choices (a preset and a length; a voice and captions), and one button
 * that puts a clip at the edit cursor: with its stand-in at once, and
 * generating straight away when something connected can make it. When
 * nothing can, the section says so in the server's words and adds the
 * stand-in all the same. A script with several paragraphs becomes one
 * narration clip a paragraph. Below: what is connected. Says what it did
 * with a bubbling `generate-status` event (`detail: { message }`).
 * @module components/molecules/generate-create
 */

import { define, html } from 'hybrids';
import { ensureConnected } from '#utils/generateUi/connected.js';
import * as on from '#utils/generateUi/createEvents.js';
import { cannotNote, pictureChoices, speechChoices } from '#utils/generateUi/createParts.js';
import { CREATE_KINDS, createView } from '#utils/generateUi/createView.js';
import { createIntent } from '#utils/generateUi/intent.js';
import { generateUi } from '#utils/generateUi/state.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';
import '#atoms/field-number/field-number.js';
import '#molecules/generate-connected/generate-connected.js';
import '#molecules/speech-voice/speech-voice.js';

/** @typedef {import('#utils/generateUi/createEvents.js').GenerateCreateHost} GenerateCreateHost */

/** @type {import('hybrids').Component<GenerateCreateHost>} */
export default define({
  tag: 'generate-create',
  kind: 'image',
  prompt: '',
  script: '',
  seconds: 5,
  preset: '',
  startFile: '',
  proxy: false,
  voice: '',
  captions: true,
  busy: false,
  problem: '',
  intent: {
    ...watch(createIntent),
    // A command asked for a kind: the section shows it.
    observe: (host, { kind }) => void (kind && Object.assign(host, { kind, problem: '' })),
  },
  ui: {
    ...watch(generateUi),
    connect: (host, key, invalidate) => {
      ensureConnected();
      return watch(generateUi).connect(host, key, invalidate);
    },
  },
  render: {
    value: (host) => {
      const view = createView(host, host.ui.connected);
      const speech = view.kind === 'speech';
      return html`
        <p class="generate-create-about">
          Describe it and it lands at the edit cursor: a stand-in at once, the real thing when a
          generator has made it.
        </p>
        <div class="generate-create-kinds seg" role="group" aria-label="What to generate">
          ${CREATE_KINDS.map(
            ({ kind, label, icon }) =>
              html`<button
                type="button"
                data-kind="${kind}"
                aria-pressed="${String(kind === view.kind)}"
                onclick="${on.handleKind}"
              >
                <app-icon name="${icon}" size="sm"></app-icon> ${label}
              </button>`,
          )}
        </div>
        <label class="generate-create-words">
          <span class="field-label">${view.label}</span>
          <textarea
            class="field-input"
            rows="${speech ? 6 : 3}"
            placeholder="${view.hint}"
            aria-invalid="${host.problem ? 'true' : 'false'}"
            spellcheck="${speech}"
            value="${speech ? host.script : host.prompt}"
            oninput="${on.handleWords}"
            onkeydown="${on.handleKeys}"
          ></textarea>
        </label>
        <div class="generate-create-choices" onfield-change="${on.handleField}">
          ${speech ? speechChoices(view, host) : pictureChoices(view, host)}
        </div>
        ${host.problem &&
        html`<p class="error-message generate-create-problem" role="alert">${host.problem}</p>`}
        <button
          type="button"
          class="${`btn ${view.can ? 'btn-primary' : 'btn-secondary'} generate-create-add`}"
          title="Ctrl + Enter in the box does the same"
          disabled="${host.busy}"
          onclick="${on.add}"
        >
          <app-icon name="${view.can ? 'sparkle' : 'plus'}" size="sm"></app-icon>
          ${host.busy ? 'Adding…' : view.action}
        </button>
        ${cannotNote(view)}
        <generate-connected></generate-connected>
      `;
    },
    shadow: false,
  },
});
