/**
 * A theme file dragged onto the page while the theme menu is open: it is
 * looked at like a file that was picked — wherever on the page it is
 * dropped, also while another file is on trial (nothing lies over the page
 * then, and a file dropped on a bare page would make the browser leave it).
 * Text dragged in from another window is taken as the text of a file. A
 * drop that some part of the page has taken for itself is left alone.
 * @module utils/themeUi/dropEvents
 */

import { startImport, tryFile, tryText } from './importRun.js';
import { themeImport } from './importState.js';
import { themeMenu } from './menuState.js';

/**
 * @param {DragEvent} event
 * @returns {boolean} True when the menu is open and a file, or plain text, is dragged
 *   that nothing else on the page has taken. Something of the editor's own that is
 *   being dragged (a clip, a found picture) carries a type of its own: not a theme
 */
function mine(event) {
  if (!themeMenu.get().open || event.defaultPrevented) return false;
  const types = [...(event.dataTransfer?.types || [])];
  if (types.includes('Files')) return true;
  return types.includes('text/plain') && types.every((type) => type.startsWith('text/'));
}

/**
 * Something is dragged over the page: say that it can be dropped.
 * @param {DragEvent} event
 */
function handleDragOver(event) {
  if (!mine(event)) return;
  event.preventDefault();
  if (!themeImport.get().dragging) themeImport.set({ dragging: true });
}

/**
 * The drag left the window.
 * @param {DragEvent} event
 */
function handleDragLeave(event) {
  if (!event.relatedTarget && themeImport.get().dragging) themeImport.set({ dragging: false });
}

/**
 * What was dropped is looked at: the first file, or else the text.
 * @param {DragEvent} event
 */
function handleDrop(event) {
  if (!mine(event)) return;
  event.preventDefault();
  const file = event.dataTransfer.files?.[0];
  const text = event.dataTransfer.getData('text/plain');
  if (themeMenu.get().view !== 'import') startImport();
  if (file) tryFile(file);
  else if (text) tryText(text);
  else themeImport.set({ dragging: false });
}

/**
 * Take the files dropped on a page while the theme menu is open.
 * @param {Document} page
 * @returns {() => void} Stop
 */
export function watchDrops(page) {
  page.addEventListener('dragover', handleDragOver);
  page.addEventListener('dragleave', handleDragLeave);
  page.addEventListener('drop', handleDrop);
  return () => {
    page.removeEventListener('dragover', handleDragOver);
    page.removeEventListener('dragleave', handleDragLeave);
    page.removeEventListener('drop', handleDrop);
  };
}
