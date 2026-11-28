/**
 * Command catalog — generated clips: open Create ▸ Generate on a picture
 * or on narration, generate what the selected clips lack, and generate
 * everything the timeline still waits for. They join the Insert and Edit
 * groups of the registry, so the shortcuts list, the keyboard and the
 * menus find them like any other command.
 * @module utils/generateUi/commands
 */

import { setAppState } from '#store/AppState.js';
import { commandsFor } from '#utils/commands/catalogKit.js';
import { generateState, isGeneratedClip } from '#utils/edl/index.js';
import { findClip } from '#utils/edl/query.js';
import { getDoc } from '#utils/editor/session.js';
import { getSelection } from '#utils/editor/view.js';
import { clipsWaiting } from './clipStatus.js';
import { openGenerate } from './intent.js';
import { generateClips, generateWaiting } from './runtime.js';

/** @typedef {import('#utils/commands/registry.js').Command} Command */

/**
 * @returns {string[]} The selected generated clips that show a stand-in or
 *   are out of date
 */
export function selectedWaiting() {
  const doc = getDoc();
  return getSelection().filter((clipId) => {
    const clip = findClip(doc, clipId)?.clip;
    return isGeneratedClip(clip) && generateState(clip) !== 'ready';
  });
}

/**
 * Generate what the selected clips lack, and show the inspector, where
 * their progress — or why nothing can make them — is said.
 * @returns {number} How many requests that makes
 */
export function generateSelected() {
  setAppState({ dockTab: 'inspector', sheetOpen: true });
  return generateClips(selectedWaiting());
}

/** @returns {boolean} True when a generated clip is a stand-in or out of date */
export const hasWaitingClips = () => clipsWaiting(getDoc()).length > 0;

const add = commandsFor('Insert');
const change = commandsFor('Edit');

/** @type {Command[]} What is added: joins the Insert group */
export const GENERATE_INSERT_COMMANDS = [
  add('generate.new', 'Generate a picture or a clip…', ['Alt+N'], () => openGenerate('image'), {
    icon: 'sparkle',
  }),
  add('speech.narrate', 'Narrate a script…', ['Alt+Shift+N'], () => openGenerate('speech'), {
    icon: 'mic',
  }),
];

/** @type {Command[]} What is done to clips that are there: joins the Edit group */
export const GENERATE_COMMANDS = [
  change('generate.run', 'Generate the selected clips', ['Alt+Shift+G'], generateSelected, {
    enabled: () => selectedWaiting().length > 0,
    icon: 'sparkle',
  }),
  change('generate.all', 'Generate everything that waits', [], () => void generateWaiting(), {
    enabled: hasWaitingClips,
  }),
];
