/**
 * Inspector section for a beat-swap composition clip: shows the pool of
 * sub-compositions with an "Open in editor" button for each, and an
 * "Add slot" button to create a new one.
 *
 * Events dispatched (bubbling):
 *   `composition-open-slot`  detail: { compositionId }
 *   `composition-add-slot`   detail: { parentCompositionId }
 * @module components/molecules/composition-inspector
 */

import { define, html, store, dispatch } from 'hybrids';
import ProjectState from '#store/ProjectState.js';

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
  const compositionId = /** @type {HTMLElement} */ (event.currentTarget).dataset.id;
  dispatch(host, 'composition-open-slot', { detail: { compositionId }, bubbles: true });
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
      const pool = /** @type {{ compositionId: string, name: string }[]} */ (params.pool || []);

      return html`
        <div class="composition-inspector">
          <div class="field-group-title">Beat switcher — Pool</div>
          ${pool.length
            ? pool.map(
                (slot) => html`
                  <div class="composition-inspector-slot">
                    <span class="composition-inspector-slot-name">${slot.name}</span>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm"
                      data-id="${slot.compositionId}"
                      onclick="${handleOpen}"
                    >
                      Open in editor
                    </button>
                  </div>
                `.key(slot.compositionId),
              )
            : html`<div class="composition-inspector-empty">No clips yet — add one below or drop media onto this clip.</div>`}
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
