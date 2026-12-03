/**
 * Event handlers for `composition-open-slot` and `composition-add-slot`
 * dispatched by `<composition-inspector>`.
 * @module utils/inspector/compositionEvents
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { api } from '#utils/api/http.js';
import { enterEditor } from '#utils/ui/editorPage.js';
import { compositionEditorUrl, navigate } from '#utils/ui/routes.js';

/**
 * Open a pool slot in the composition editor, passing the current
 * adaptation as the parent so the back button returns here.
 * @param {HTMLElement} _host
 * @param {CustomEvent<{ compositionId: string }>} event
 */
export function handleCompositionOpenSlot(_host, event) {
  event.stopPropagation();
  const { compositionId } = event.detail;
  const { projectId, adaptationId } = store.get(ProjectState);
  if (!projectId || !compositionId) return;
  navigate(compositionEditorUrl(projectId, compositionId));
  enterEditor(projectId, '', compositionId, adaptationId);
}

/**
 * Create a new child composition, add it to the parent's pool params,
 * then open it in the composition editor.
 * @param {HTMLElement} _host
 * @param {CustomEvent<{ parentCompositionId: string }>} event
 */
export async function handleCompositionAddSlot(_host, event) {
  event.stopPropagation();
  const { parentCompositionId } = event.detail;
  const { projectId, adaptationId, compositions } = store.get(ProjectState);
  if (!projectId || !parentCompositionId) return;

  const parent = compositions.find((c) => c.compositionId === parentCompositionId);
  const parentParams = parent?.paramsJson ? JSON.parse(parent.paramsJson) : {};
  const pool = /** @type {{ compositionId: string, name: string }[]} */ (parentParams.pool || []);
  const slotName = `Clip ${pool.length + 1}`;

  try {
    // Create the child composition on the server
    const child = await api(`/projects/${projectId}/compositions`, {
      body: { name: slotName, resolution: parent?.resolution || '1920x1080', fps: parent?.fps || 30, internal: true },
    });

    // Add it to the parent's pool params
    const newPool = [...pool, { compositionId: child.id, name: child.name }];
    const newParams = { ...parentParams, pool: newPool };
    await api(`/projects/${projectId}/compositions/${parentCompositionId}`, {
      method: 'PUT',
      body: { params: newParams },
    });

    // Refresh compositions in ProjectState so the inspector re-renders
    const updatedCompositions = store.get(ProjectState).compositions.map((c) =>
      c.compositionId === parentCompositionId
        ? { ...c, paramsJson: JSON.stringify(newParams) }
        : c,
    );
    store.set(ProjectState, {
      compositions: [
        ...updatedCompositions,
        { compositionId: child.id, name: child.name, projectId, resolution: parent?.resolution || '1920x1080', fps: parent?.fps || 30, duration: 0, kind: '', paramsJson: '' },
      ],
    }).catch(() => {});

    // Navigate into the new slot
    navigate(compositionEditorUrl(projectId, child.id));
    enterEditor(projectId, '', child.id, adaptationId);
  } catch (err) {
    console.error('[composition] add slot:', err);
  }
}
