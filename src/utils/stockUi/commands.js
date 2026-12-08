/**
 * Command catalog — found pictures: "Find pictures…" brings the media bin
 * forward on its search, with the keyboard in the search box. Joins the
 * Insert group of the registry, so the shortcuts list and the keyboard
 * find it like any other command. Loading it also registers the "Credit"
 * badge of timeline clips.
 * @module utils/stockUi/commands
 */

import { setAppState } from '#store/AppState.js';
import { commandsFor } from '#utils/commands/catalogKit.js';
import './badge.js';
import { openFinder } from './finder.js';

/** @typedef {import('#utils/commands/registry.js').Command} Command */

/** Show the picture search: the Media tab (the sheet, on a narrow screen), then its box. */
export function findPictures() {
  setAppState({ dockTab: 'media', sheetOpen: true });
  openFinder();
}

const add = commandsFor('Insert');

/** @type {Command[]} */
export const STOCK_COMMANDS = [
  add('stock.find', 'Find pictures…', ['Alt+I'], findPictures, { icon: 'image' }),
];
