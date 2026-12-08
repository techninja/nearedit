/**
 * Composition dialog organism — the form for creating or editing a composition:
 * name, resolution and frame rate.
 * State: `compositionDialog` of `#utils/projects/projectPage.js`.
 * @module components/organisms/composition-dialog
 */

import { html, define } from 'hybrids';
import {
  closeCompositionDialog,
  setCompositionField,
  submitComposition,
} from '#utils/projects/compositionActions.js';
import { projectPageState } from '#utils/projects/projectPage.js';
import { dialogFrame } from '#utils/ui/dialogFrame.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-dialog/index.js';

/**
 * @typedef {Object} CompositionDialogHost
 * @property {import('#utils/projects/projectPage.js').ProjectPageState} state
 */

/** @param {CompositionDialogHost} _host @param {InputEvent} event */
const handleName = (_host, event) =>
  setCompositionField('name', /** @type {HTMLInputElement} */ (event.target).value);

/** @param {CompositionDialogHost} _host @param {InputEvent} event */
const handleResolution = (_host, event) =>
  setCompositionField('resolution', /** @type {HTMLInputElement} */ (event.target).value);

/** @param {CompositionDialogHost} _host @param {InputEvent} event */
const handleFps = (_host, event) =>
  setCompositionField('fps', Number(/** @type {HTMLInputElement} */ (event.target).value));

/** @param {CompositionDialogHost} _host @param {Event} event */
function handleSubmit(_host, event) {
  event.preventDefault();
  submitComposition();
}

/** @param {import('#utils/projects/projectPage.js').ProjectPageState} state */
function body({ compositionDialog: dialog }) {
  const { values, error } = dialog;
  return html`
    <form id="composition-dialog-form" class="composition-dialog-form" onsubmit="${handleSubmit}">
      <label class="composition-dialog-field">
        <span>Name</span>
        <input
          class="field-input"
          name="name"
          maxlength="200"
          autocomplete="off"
          data-autofocus
          placeholder="e.g. Logo sting"
          value="${values.name}"
          oninput="${handleName}"
        />
      </label>
      <label class="composition-dialog-field">
        <span>Resolution</span>
        <input
          class="field-input"
          name="resolution"
          placeholder="1920x1080"
          value="${values.resolution}"
          oninput="${handleResolution}"
        />
      </label>
      <label class="composition-dialog-field">
        <span>Frame rate</span>
        <input
          class="field-input"
          name="fps"
          type="number"
          min="1"
          max="240"
          value="${values.fps}"
          oninput="${handleFps}"
        />
      </label>
      ${error ? html`<p class="error-message" role="alert">${error}</p>` : html``}
    </form>
  `;
}

/** @param {NonNullable<import('#utils/projects/projectPage.js').ProjectPageState['compositionDialog']>} dialog */
function footer(dialog) {
  const label = dialog.editingId ? 'Save' : 'Create composition';
  return html`
    <button type="button" class="btn btn-secondary" onclick="${closeCompositionDialog}">
      Cancel
    </button>
    <button
      type="submit"
      form="composition-dialog-form"
      class="btn btn-primary"
      disabled="${dialog.busy}"
    >
      ${dialog.busy ? 'Working…' : label}
    </button>
  `;
}

/** @type {import('hybrids').Component<CompositionDialogHost>} */
export default define({
  tag: 'composition-dialog',
  state: watch(projectPageState),
  render: {
    value: ({ state }) =>
      state.compositionDialog
        ? html`<app-dialog open onclose="${closeCompositionDialog}">
            ${dialogFrame({
              title: state.compositionDialog.editingId ? 'Edit composition' : 'New composition',
              body: body(state),
              footer: footer(state.compositionDialog),
              onClose: closeCompositionDialog,
            })}
          </app-dialog>`
        : html``,
    shadow: false,
  },
});
