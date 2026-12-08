/**
 * State of bringing a theme in from a file: the text that was picked,
 * dropped or pasted, what the server says it would be, the name it will be
 * kept under, and what went wrong.
 * @module utils/themeUi/importState
 */

import { createObservable } from '#utils/ui/observable.js';

/**
 * @typedef {Object} ThemeImportState
 * @property {'pick'|'try'} step - Giving a file; or looking at it on the page
 * @property {string} text - The text of the file
 * @property {string} fileName - The file it came from; '' when it was pasted
 * @property {string} pasted - What is typed or pasted in the text field
 * @property {import('./api.js').ThemeAnswer|null} answer - What the file would be
 * @property {string} name - The name it will be kept under
 * @property {string} busy - What is being done right now, as words; '' when idle
 * @property {string} error - Why reading or keeping failed
 * @property {string[]} problems - What is wrong with a file that was refused
 * @property {boolean} dragging - A file is being dragged over the page
 */

/** @type {ThemeImportState} */
export const NO_IMPORT = Object.freeze({
  step: 'pick',
  text: '',
  fileName: '',
  pasted: '',
  answer: null,
  name: '',
  busy: '',
  error: '',
  problems: [],
  dragging: false,
});

/** @type {import('#utils/ui/observable.js').Observable<ThemeImportState>} */
export const themeImport = createObservable({ ...NO_IMPORT });
