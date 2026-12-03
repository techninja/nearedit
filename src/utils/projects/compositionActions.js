/**
 * What the project page can do to compositions: create, rename, delete.
 * @module utils/projects/compositionActions
 */

import {
  createComposition,
  deleteComposition,
  updateComposition,
} from '#utils/projects/compositionsApi.js';
import { projectPageState, reloadProject } from '#utils/projects/projectPage.js';
import { confirmAction } from '#utils/ui/confirm.js';
import { showError, showToast } from '#utils/ui/toast.js';

const DEFAULT_VALUES = { name: '', resolution: '1920x1080', fps: 30 };

/** @param {Partial<NonNullable<typeof projectPageState extends { get(): { compositionDialog: infer D } } ? D : never>>} patch */
function patchDialog(patch) {
  const { compositionDialog } = projectPageState.get();
  if (compositionDialog)
    projectPageState.set({ compositionDialog: { ...compositionDialog, ...patch } });
}

/** Open the form for a new composition. */
export function openNewComposition() {
  projectPageState.set({
    compositionDialog: { editingId: '', values: { ...DEFAULT_VALUES }, busy: false, error: '' },
  });
}

/** Open the form to rename/resize an existing composition. @param {string} id */
export function openEditComposition(id) {
  const comp = projectPageState.get().project?.compositions?.find((c) => c.id === id);
  if (!comp) return;
  projectPageState.set({
    compositionDialog: {
      editingId: id,
      values: { name: comp.name, resolution: comp.resolution, fps: comp.fps },
      busy: false,
      error: '',
    },
  });
}

/** Close the form. */
export const closeCompositionDialog = () => projectPageState.set({ compositionDialog: null });

/**
 * Change one field of the open form.
 * @param {string} key
 * @param {string|number} value
 */
export function setCompositionField(key, value) {
  const { compositionDialog } = projectPageState.get();
  if (!compositionDialog) return;
  patchDialog({ values: { ...compositionDialog.values, [key]: value }, error: '' });
}

/** Create or update from the open form. @returns {Promise<void>} */
export async function submitComposition() {
  const { id, compositionDialog: dialog } = projectPageState.get();
  if (!dialog || dialog.busy) return;
  const { name, resolution, fps } = dialog.values;
  if (!name.trim()) return patchDialog({ error: 'Name is required' });
  patchDialog({ busy: true, error: '' });
  try {
    const saved = dialog.editingId
      ? await updateComposition(id, dialog.editingId, { name, resolution, fps })
      : await createComposition(id, { name, resolution, fps });
    await reloadProject();
    closeCompositionDialog();
    showToast({
      kind: 'success',
      title: `${dialog.editingId ? 'Saved' : 'Created'} "${saved.name}"`,
    });
  } catch (err) {
    patchDialog({ busy: false, error: err.message });
  }
}

/**
 * Delete a composition after confirmation.
 * @param {{ id: string, name: string }} composition
 * @returns {Promise<void>}
 */
export async function removeComposition(composition) {
  const sure = await confirmAction({
    title: `Delete "${composition.name}"?`,
    message: "The composition's EDL file will be deleted. This cannot be undone.",
    confirmLabel: 'Delete composition',
    danger: true,
  });
  if (!sure) return;
  try {
    await deleteComposition(projectPageState.get().id, composition.id);
    showToast({ title: `Deleted "${composition.name}"` });
  } catch (err) {
    showError('Could not delete the composition', err);
  }
  await reloadProject();
}
