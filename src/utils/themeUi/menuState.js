/**
 * State of the theme menu: whether it is open, which of its two views
 * shows — the list of themes, or bringing one in from a file — the themes
 * the server lists, the entry that is being tried on the page, and what
 * the last action did. The file being brought in lives in `importState.js`.
 * @module utils/themeUi/menuState
 */

import { createObservable } from '#utils/ui/observable.js';

/**
 * @typedef {Object} ThemeMenuState
 * @property {boolean} open
 * @property {'list'|'import'} view
 * @property {import('./api.js').ThemeEntry[]} themes - As the server lists them; empty
 *   until the list was read once
 * @property {'idle'|'loading'|'ready'|'failed'} list - Where reading the list stands
 * @property {string} error - Why the list could not be read
 * @property {string} active - The entry the pointer or the keyboard is on (`system` or
 *   a theme's id): it is tried on the page; '' when none
 * @property {string} busy - The id of a theme that is being removed
 * @property {string} said - What the last action did, in words
 */

/** @type {import('#utils/ui/observable.js').Observable<ThemeMenuState>} */
export const themeMenu = createObservable({
  open: false,
  view: 'list',
  themes: [],
  list: 'idle',
  error: '',
  active: '',
  busy: '',
  said: '',
});
