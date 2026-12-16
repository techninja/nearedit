/**
 * Behaviour of the takes strip (`<generate-takes>`): choosing which take a
 * clip plays and removing one are one undo step each — a take with a
 * length gives the clip that length, and what follows moves or stays as
 * the editor's ripple setting says — and a narration take can be heard
 * where it is.
 * @module utils/generateUi/takeEvents
 */

import { chooseTake, removeTake } from '#utils/edl/index.js';
import { edit } from '#utils/editor/session.js';
import { getView } from '#utils/editor/view.js';
import { finishEdit } from '#utils/inspector/gesture.js';
import { audioUrl } from '#utils/playback/mediaUrl.js';
import { listenTo } from './listen.js';
import { forgetTake } from './runtime.js';

/**
 * @typedef {Object} GenerateTakesHost
 * @property {any} clip - The generated clip
 * @property {boolean} locked
 * @property {import('./listen.js').ListenState} listening
 * @property {number} waves - Grows when a waveform arrives
 */

/** @typedef {GenerateTakesHost & HTMLElement} Host */

/** @type {(event: Event) => number} The take a button is about */
const indexOf = (event) => {
  const button = /** @type {HTMLElement} */ (event.currentTarget);
  return Number(/** @type {HTMLElement} */ (button.closest('[data-take]')).dataset.take);
};

/** @returns {{ ripple: boolean, autoCrossfade: boolean }} How a changed length is taken */
function lengthOptions() {
  const { ripple, autoCrossfade } = getView();
  return { ripple, autoCrossfade };
}

/** Play this take. @param {Host} host @param {Event} event */
export function handleChoose(host, event) {
  const index = indexOf(event);
  const { clipId } = host.clip;
  finishEdit();
  edit((doc) => chooseTake(doc, clipId, index, lengthOptions()));
}

/**
 * Remove a take from the clip. Its file stays on disk; it is not put back
 * by itself.
 * @param {Host} host
 * @param {Event} event
 */
export function handleRemove(host, event) {
  const index = indexOf(event);
  const { clipId, generate } = host.clip;
  event.stopPropagation();
  finishEdit();
  forgetTake(generate.takes[index]?.key || '');
  edit((doc) => removeTake(doc, clipId, index, lengthOptions()));
}

/** Hear a narration take, or stop it. @param {Host} host @param {Event} event */
export function handleListen(host, event) {
  const file = host.clip.generate.takes[indexOf(event)]?.file;
  event.stopPropagation();
  if (file) listenTo(`take:${file}`, () => audioUrl(file));
}
