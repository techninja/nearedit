/**
 * Inspector section for a beat-swap composition clip: shows the pool of
 * sub-compositions with an "Open in editor" button for each, and an
 * "Add slot" button to create a new one. Also renders the beat-swap
 * params (transition, playMode, order, etc.) via `<param-form>`.
 *
 * Events dispatched (bubbling):
 *   `composition-open-slot`  detail: { compositionId, clipName }
 *   `composition-add-slot`   detail: { parentCompositionId }
 * @module components/molecules/composition-inspector
 */

import { define, html, store, dispatch } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { api } from '#utils/api/http.js';
import { BEAT_SWAP_FIELDS, resolveBeatSwapParams } from '#utils/compositions/beatSwap.js';
import '#molecules/director-form/index.js';

/** @typedef {import('#utils/inspector/model.js').InspectorModel} InspectorModel */

/**
 * The one composition clip in the selection, or null.
 * @param {InspectorModel} model
 * @returns {{ clip: any, compositionId: string } | null}
 */
function compositionSubject(model) {
  if (model.refs?.length !== 1) return null;
  const [{ clip }] = model.refs;
  const id = clip?.composition?.compositionId;
  return id ? { clip, compositionId: id } : null;
}

/** @param {any & HTMLElement} host @param {CustomEvent} event */
function handleOpen(host, event) {
  const el = /** @type {HTMLElement} */ (event.currentTarget);
  dispatch(host, 'composition-open-slot', {
    detail: { compositionId: el.dataset.id, clipName: el.dataset.name },
    bubbles: true,
  });
}

/** @param {any & HTMLElement} host */
function handleAdd(host) {
  const subject = compositionSubject(host.model);
  if (!subject) return;
  dispatch(host, 'composition-add-slot', {
    detail: { parentCompositionId: subject.compositionId },
    bubbles: true,
  });
}

/** @param {any & HTMLElement} host @param {CustomEvent} event */
function handleParamChange(host, event) {
  event.stopPropagation();
  const { key, value } = event.detail;
  const subject = compositionSubject(host.model);
  if (!subject) return;
  const { projectId, compositions } = host.project;
  const comp = compositions.find((c) => c.compositionId === subject.compositionId);
  if (!comp) return;
  const current = comp.paramsJson ? JSON.parse(comp.paramsJson) : {};
  const updated = { ...current, [key]: value };
  api(`/projects/${projectId}/compositions/${subject.compositionId}`, {
    method: 'PUT',
    body: { params: updated },
  })
    .then(() => {
      window.dispatchEvent(new CustomEvent('composition-params-changed'));
    })
    .catch((err) => console.error('[composition-inspector] param save:', err));
  // Optimistically update ProjectState so the form reflects the change immediately
  store
    .set(ProjectState, {
      compositions: compositions.map((c) =>
        c.compositionId === subject.compositionId
          ? { ...c, paramsJson: JSON.stringify(updated) }
          : c,
      ),
    })
    .catch(() => {});
}

/** @type {import('hybrids').Component<{ model: InspectorModel, project: any }>} */
export default define({
  tag: 'composition-inspector',
  model: { value: /** @type {any} */ ({}) },
  project: store(ProjectState),
  render: {
    value: (host) => {
      const subject = compositionSubject(host.model);
      if (!subject) return html``;

      const allComps = host.project.compositions || [];
      const comp = allComps.find((c) => c.compositionId === subject.compositionId);
      if (!comp || comp.kind !== 'beat_swap') return html``;

      const params = comp.paramsJson ? JSON.parse(comp.paramsJson) : {};
      const resolved = resolveBeatSwapParams(params);
      const pool = /** @type {{ compositionId: string, name: string }[]} */ (params.pool || []);

      return html`
        <div class="composition-inspector" onfieldchange="${handleParamChange}">
          <param-form
            fields="${BEAT_SWAP_FIELDS}"
            values="${resolved}"
            problems="${{}}"
            llm="${null}"
            files="${[]}"
          ></param-form>
          <div class="field-group-title">Beat switcher — Pool</div>
          ${pool.length
            ? pool.map((slot) =>
                html`
                  <div class="composition-inspector-slot">
                    <span class="composition-inspector-slot-name">${slot.name}</span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm"
                      data-id="${slot.compositionId}"
                      data-name="${slot.name}"
                      onclick="${handleOpen}"
                    >
                      Open in editor
                    </button>
                  </div>
                `.key(slot.compositionId),
              )
            : html`<div class="composition-inspector-empty">
                No clips yet — add one below or drop media onto this clip.
              </div>`}
          <div class="composition-inspector-actions">
            <button
              type="button"
              class="btn"
              disabled="${host.model.locked}"
              onclick="${handleAdd}"
            >
              + Add slot
            </button>
          </div>
        </div>
      `;
    },
    shadow: false,
  },
});
