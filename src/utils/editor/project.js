/**
 * Opening and saving an adaptation — glue between the API, the edit
 * session and the stores. The editor page calls `openAdaptation` on entry
 * and `closeAdaptation` on exit; everything in between autosaves.
 * @module utils/editor/project
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import ViewState from '#store/ViewState.js';
import { api } from '#utils/api/http.js';
import { fromSavedDocument, toSavedDocument } from '#utils/edl/savedDocument.js';
import { getDoc, loadDoc, onDocChange } from '#utils/editor/session.js';

const SAVE_DELAY_MS = 800;

let saveTimer = 0;
let saving = false;
let saveAgain = false;
/** @type {(() => void)|null} */
let stopListening = null;
/** @type {({ projectId: string, adaptationId: string, compositionId: string })|null} */
let open = null;

/** @param {Partial<import('#store/ProjectState.js').ProjectStateShape>} patch */
function setProject(patch) {
  store.set(ProjectState, patch).catch((err) => console.error('[project] store update:', err));
}

/** Write the current document to the server now. @returns {Promise<boolean>} true on success */
export async function saveNow() {
  clearTimeout(saveTimer);
  if (!open) return false;
  if (saving) {
    saveAgain = true;
    return false;
  }
  saving = true;
  const { projectId, adaptationId, compositionId } = open;
  const edlUrl = compositionId
    ? `/projects/${projectId}/compositions/${compositionId}/edl`
    : `/projects/${projectId}/edl/${adaptationId}`;
  try {
    const body = toSavedDocument(getDoc(), store.get(ViewState));
    await api(edlUrl, { method: 'PUT', body });
    const stillOpen = compositionId
      ? open?.compositionId === compositionId
      : open?.adaptationId === adaptationId;
    if (stillOpen) setProject({ dirty: saveAgain, saveError: '' });
    return true;
  } catch (err) {
    const stillOpen = compositionId
      ? open?.compositionId === compositionId
      : open?.adaptationId === adaptationId;
    if (stillOpen) setProject({ saveError: err.message });
    return false;
  } finally {
    saving = false;
    if (saveAgain) {
      saveAgain = false;
      scheduleSave();
    }
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = /** @type {any} */ (setTimeout(saveNow, SAVE_DELAY_MS));
}

/**
 * Load an adaptation or composition into the editor.
 * @param {string} projectId @param {string} adaptationId
 * @param {string} [compositionId] @param {string} [parentAdaptationId]
 * @param {string} [parentAdaptationName] @param {string} [parentClipName]
 * @returns {Promise<{ project: any, adaptation: any }>}
 */
export async function openAdaptation(
  projectId,
  adaptationId,
  compositionId = '',
  parentAdaptationId = '',
  parentAdaptationName = '',
  parentClipName = '',
) {
  await closeAdaptation();
  setProject({
    projectId,
    adaptationId,
    compositionId,
    parentAdaptationId,
    parentAdaptationName,
    parentClipName,
    loaded: false,
    dirty: false,
    saveError: '',
  });
  const project = await api(`/projects/${projectId}`);
  let adaptation, edlUrl;
  if (compositionId) {
    const comp = (project.compositions || []).find((c) => c.id === compositionId);
    if (!comp) throw new Error('Composition not found in this project');
    adaptation = { name: comp.name, aspectRatio: 'custom', resolution: comp.resolution };
    edlUrl = `/projects/${projectId}/compositions/${compositionId}/edl`;
  } else {
    adaptation = (project.adaptations || []).find((a) => a.id === adaptationId);
    if (!adaptation) throw new Error('Adaptation not found in this project');
    edlUrl = `/projects/${projectId}/edl/${adaptationId}`;
  }
  const { edl, view } = fromSavedDocument(await api(edlUrl));
  loadDoc(edl);
  await store.set(ViewState, { ...view, playing: false, selection: [], scrollY: 0 });
  open = { projectId, adaptationId, compositionId };
  stopListening = onDocChange((_doc, info) => {
    if (info.transient || info.reason === 'load') return;
    setProject({ dirty: true });
    scheduleSave();
  });
  setProject({
    projectName: project.name || '',
    adaptationName: adaptation.name || '',
    aspectRatio: adaptation.aspectRatio || '16:9',
    compositions: (project.compositions || []).map((c) => ({
      compositionId: c.id,
      name: c.name,
      projectId,
      resolution: c.resolution || '1920x1080',
      fps: c.fps || 30,
      duration: c.duration || 0,
      kind: c.kind || '',
      paramsJson: c.params ? JSON.stringify(c.params) : '',
    })),
    loaded: true,
  });
  return { project, adaptation };
}

/** Flush pending changes and detach from the open adaptation. */
export async function closeAdaptation() {
  stopListening?.();
  stopListening = null;
  if (open && store.get(ProjectState).dirty) await saveNow();
  clearTimeout(saveTimer);
  open = null;
  setProject({ loaded: false });
}

/** @returns {{ projectId: string, adaptationId: string }|null} */
export const currentAdaptation = () => open;
