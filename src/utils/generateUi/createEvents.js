/**
 * Behaviour of Create ▸ Generate (`<generate-create>`): choose what to ask
 * for, write the words, pick the one or two choices, and press the one
 * button — which puts a clip at the edit cursor with its stand-in and
 * starts generating when something can. The Create tab's status line
 * hears what happened (`generate-status`).
 * @module utils/generateUi/createEvents
 */

import { dispatch } from 'hybrids';
import { addGenerated, uploadStartImage } from './createActions.js';
import { addNarration } from './narrate.js';

/**
 * @typedef {Object} GenerateCreateHost
 * @property {'image'|'video'|'speech'} kind - What is asked for
 * @property {string} prompt - The words of a picture or a clip
 * @property {string} script - The words of narration
 * @property {number} seconds - The length of a clip
 * @property {string} preset - '' lets the server choose
 * @property {string} startFile - Absolute path of the start image; '' for none
 * @property {boolean} proxy - Generate a low-res preview take first
 * @property {string} voice - '' is the engine's first
 * @property {boolean} captions - Narration gets captions
 * @property {boolean} busy - A clip is being added
 * @property {string} problem - Why nothing was added
 * @property {{ kind: string, serial: number }} intent - What a command asked to show
 * @property {import('./state.js').GenerateUi} ui
 */

/** @typedef {GenerateCreateHost & HTMLElement} Host */

/** @param {Host} host @param {Event} event */
export function handleKind(host, event) {
  const { kind } = /** @type {HTMLElement} */ (event.currentTarget).dataset;
  Object.assign(host, { kind, problem: '', preset: '', startFile: '' });
}

/** The words changed. @param {Host} host @param {Event} event */
export function handleWords(host, event) {
  const { value } = /** @type {HTMLTextAreaElement} */ (event.target);
  if (host.kind === 'speech') host.script = value;
  else host.prompt = value;
  host.problem = '';
}

/** @param {Host} host @param {Event} event */
export function handleStartFile(host, event) {
  const file = /** @type {HTMLInputElement} */ (event.target).files?.[0];
  if (!file) {
    host.startFile = '';
    return;
  }
  uploadStartImage(file)
    .then((path) => {
      host.startFile = path;
    })
    .catch(() => {
      host.startFile = '';
    });
}

/** @param {Host} host @param {Event} event */
export function handlePreset(host, event) {
  host.preset = /** @type {HTMLSelectElement} */ (event.target).value;
}

/** @param {Host} host @param {Event} event */
export function handleProxy(host, event) {
  host.proxy = /** @type {HTMLInputElement} */ (event.target).checked;
}

/** @param {Host} host @param {Event} event */
export function handleCaptions(host, event) {
  host.captions = /** @type {HTMLInputElement} */ (event.target).checked;
}

/**
 * The length box and the voice picker report like inspector fields.
 * @param {Host} host
 * @param {CustomEvent<import('#utils/inspector/fieldEvents.js').FieldChangeDetail>} event
 */
export function handleField(host, event) {
  const { name, value, phase } = event.detail;
  event.stopPropagation();
  if (phase === 'cancel') return;
  if (name === 'seconds' && Number.isFinite(value)) host.seconds = value;
  if (name === 'voice') host.voice = String(value || '');
}

/**
 * Add what is described. One at a time: the button waits for the clip.
 * @param {Host} host
 * @returns {Promise<void>}
 */
export async function add(host) {
  if (host.busy) return;
  const speech = host.kind === 'speech';
  const words = (speech ? host.script : host.prompt).trim();
  if (!words) {
    host.problem = speech ? 'Type what should be said first' : 'Describe it first';
    return;
  }
  Object.assign(host, { busy: true, problem: '' });
  try {
    const { voice, captions, preset, seconds, startFile, proxy } = host;
    const kind = host.kind === 'video' ? 'video' : 'image';
    const added = speech
      ? await addNarration({ text: host.script, voice, captions })
      : await addGenerated({ kind, prompt: words, preset, seconds, startFile, proxy });
    if (!added.clipIds.length) host.problem = added.message;
    else if (speech) host.script = '';
    else host.prompt = '';
    dispatch(host, 'generate-status', { detail: { message: added.message }, bubbles: true });
  } catch (err) {
    host.problem = String(/** @type {any} */ (err)?.message || err);
  } finally {
    host.busy = false;
  }
}

/**
 * Keys typed in the box stay there; Ctrl or Cmd + Enter adds, Escape
 * leaves the box — the editor's keys work again.
 * @param {Host} host
 * @param {KeyboardEvent} event
 */
export function handleKeys(host, event) {
  event.stopPropagation();
  if (event.key === 'Escape') /** @type {HTMLElement} */ (event.target).blur();
  if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  add(host);
}

/**
 * The Create tab's status line says what Generate did.
 * @param {{ status: string }} panel - `<create-panel>`
 * @param {CustomEvent<{ message: string }>} event
 */
export function handleGenerateStatus(panel, event) {
  event.stopPropagation();
  panel.status = event.detail.message;
}
