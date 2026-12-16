/**
 * Behaviour of the inspector's Credit group (`<credit-inspector>`): a
 * field that was left writes its part of the credit (one undo step, for
 * every selected clip), "Remove" takes the credit away, and "Put the
 * credit back" gives a clip the credit its file asks for.
 * @module utils/stockUi/creditEvents
 */

import { setCredit } from '#utils/edl/credit.js';
import { findClip } from '#utils/edl/query.js';
import { edit } from '#utils/editor/session.js';
import { getMediaItem } from '#utils/media/library.js';
import { creditFromSource } from '#utils/stock/credit.js';
import { setCreditField } from './creditForm.js';
import { creditSubject } from './creditSubject.js';

/**
 * @typedef {Object} CreditInspectorHost
 * @property {import('#utils/inspector/model.js').InspectorModel} model
 * @property {number} library - Counts changes of the media list
 * @property {boolean} more - The fields under "More" show
 */

/** @typedef {CreditInspectorHost & HTMLElement} Host */

/** @param {string} file @returns {any} Where a media file came from, when it says */
const sourceOf = (file) => getMediaItem(file)?.source || null;

/**
 * @param {{ model: CreditInspectorHost['model'] }} host
 * @returns {import('./creditSubject.js').CreditSubject|null}
 */
export const subjectOf = (host) => creditSubject(host.model, sourceOf);

/**
 * A field was left, or Enter pressed in it: its part of the credit is written.
 * @param {Host} host
 * @param {Event} event
 */
export function handleChange(host, event) {
  const input = /** @type {HTMLInputElement} */ (event.target);
  event.stopPropagation();
  const subject = subjectOf(host);
  const name = input.dataset.credit;
  if (!subject || !name || host.model.locked) return;
  edit((doc) => setCreditField(doc, subject.clipIds, name, input.value));
}

/**
 * Keys in a field never reach the editor's shortcuts; Enter finishes the
 * field, Escape puts back what it held.
 * @param {Host} host
 * @param {KeyboardEvent} event
 */
export function handleKeys(host, event) {
  const input = /** @type {HTMLInputElement} */ (event.target);
  event.stopPropagation();
  if (event.key === 'Enter') input.blur();
  if (event.key !== 'Escape') return;
  input.value = input.dataset.was || '';
  input.blur();
}

/** "Remove": the selected clips owe nothing any more. @param {Host} host */
export function handleRemove(host) {
  const subject = subjectOf(host);
  if (subject && !host.model.locked) edit((doc) => setCredit(doc, subject.clipIds, null));
}

/**
 * "Put the credit back": each selected clip without one gets what its file
 * asks for — one undo step.
 * @param {Host} host
 */
export function handleRestore(host) {
  const subject = subjectOf(host);
  if (!subject || host.model.locked) return;
  edit((doc) =>
    subject.restorable.reduce((next, clipId) => {
      const credit = creditFromSource(sourceOf(findClip(next, clipId)?.clip.sourceFile));
      return credit ? setCredit(next, [clipId], credit) : next;
    }, doc),
  );
}

/** The "More" fold. @param {Host} host */
export function handleMore(host) {
  host.more = !host.more;
}
