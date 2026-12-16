/**
 * Composition tree organism — the project's reusable mini-timelines.
 * Each row opens the composition in the editor and offers edit and delete.
 * State: `#utils/projects/projectPage.js`.
 * @module components/organisms/composition-tree
 */

import { html, define } from 'hybrids';
import {
  openEditComposition,
  openNewComposition,
  removeComposition,
} from '#utils/projects/compositionActions.js';
import { projectPageState } from '#utils/projects/projectPage.js';
import { compositionEditorUrl } from '#utils/ui/routes.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/index.js';

/**
 * @typedef {Object} CompositionTreeHost
 * @property {import('#utils/projects/projectPage.js').ProjectPageState} state
 */

/** @param {CompositionTreeHost} _host @param {Event} event */
function handleEdit(_host, event) {
  const id = /** @type {HTMLElement} */ (event.currentTarget).dataset.id;
  openEditComposition(id);
}

/** @param {CompositionTreeHost} _host @param {Event} event */
function handleDelete(_host, event) {
  const el = /** @type {HTMLElement} */ (event.currentTarget);
  const comp = { id: el.dataset.id, name: el.dataset.name };
  removeComposition(comp);
}

/** @type {import('hybrids').Component<CompositionTreeHost>} */
export default define({
  tag: 'composition-tree',
  state: watch(projectPageState),
  render: {
    value: ({ state }) => {
      const compositions = (state.project?.compositions || []).filter((c) => !c.internal);
      return html`
        <section class="app-card" aria-labelledby="composition-tree-title">
          <header class="app-card-header">
            <h2 class="app-card-title" id="composition-tree-title">
              <app-icon name="film" size="sm"></app-icon> Compositions
            </h2>
            <button type="button" class="btn btn-secondary" onclick="${openNewComposition}">
              <app-icon name="plus" size="sm"></app-icon> New composition
            </button>
          </header>
          <p class="app-muted composition-tree-intro">
            Reusable mini-timelines — a logo sting, a beat switcher, a transition — that can be
            dropped into any adaptation as a single clip.
          </p>
          ${compositions.length
            ? html`<ul class="composition-tree-list">
                ${compositions.map((comp) => {
                  const projectId = state.project?.id || '';
                  return html`<li class="composition-tree-row">
                    <a
                      class="composition-tree-name"
                      href="${compositionEditorUrl(projectId, comp.id)}"
                      >${comp.name}</a
                    >
                    <span class="composition-tree-meta app-muted"
                      >${comp.resolution} &nbsp;${comp.fps}fps</span
                    >
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm"
                      data-id="${comp.id}"
                      onclick="${handleEdit}"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      class="btn btn-ghost btn-sm btn-danger"
                      data-id="${comp.id}"
                      data-name="${comp.name}"
                      onclick="${handleDelete}"
                    >
                      <app-icon name="trash" size="sm"></app-icon>
                    </button>
                  </li>`.key(comp.id);
                })}
              </ul>`
            : html``}
        </section>
      `;
    },
    shadow: false,
  },
});
