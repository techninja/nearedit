/**
 * A theme file dragged onto the open theme menu, or onto the page behind
 * it: it is looked at like a file that was picked. Text dragged in from
 * another window is taken as the text of a file.
 * @module utils/themeUi/dropEvents
 */

import { startImport, tryFile, tryText } from './importRun.js';
import { themeImport } from './importState.js';
import { themeMenu } from './menuState.js';

/**
 * @param {DragEvent} event
 * @returns {boolean} True when what is dragged is a file or text
 */
const carries = (event) =>
  ['Files', 'text/plain'].some((type) => event.dataTransfer?.types.includes(type));

/**
 * Something is dragged over: say that it can be dropped here.
 * @param {unknown} _host
 * @param {DragEvent} event
 */
export function handleDragOver(_host, event) {
  if (!carries(event)) return;
  event.preventDefault();
  if (!themeImport.get().dragging) themeImport.set({ dragging: true });
}

/**
 * @param {unknown} _host
 * @param {DragEvent} event
 */
export function handleDragLeave(_host, event) {
  const area = /** @type {HTMLElement} */ (event.currentTarget);
  if (!area.contains(/** @type {Node|null} */ (event.relatedTarget))) {
    themeImport.set({ dragging: false });
  }
}

/**
 * What was dropped is looked at: the first file, or else the text.
 * @param {unknown} _host
 * @param {DragEvent} event
 */
export function handleDrop(_host, event) {
  if (!carries(event)) return;
  event.preventDefault();
  const file = event.dataTransfer.files?.[0];
  const text = event.dataTransfer.getData('text/plain');
  if (themeMenu.get().view !== 'import') startImport();
  if (file) tryFile(file);
  else if (text) tryText(text);
  else themeImport.set({ dragging: false });
}
