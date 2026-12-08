/**
 * The credits card from the editor's side: placing it (it fills itself
 * from what the timeline owes — `insertCredits`), bringing the one that is
 * there up to date, and knowing when it no longer says what is owed. The
 * card is the `credits` element of the project's brand kit, but it is not
 * placed like the other elements: nobody types its lines.
 * Contract: docs/app-spec/STOCK.md § Where the credits go.
 * @module utils/stockUi/creditsCard
 */

import { currentKit } from '#utils/brandUi/kitState.js';
import { CREDITS_ELEMENT, creditCards, credits, insertCredits } from '#utils/edl/index.js';
import { findClip, newClipIds } from '#utils/edl/index.js';
import { edit, getDoc } from '#utils/editor/session.js';
import { setSelection } from '#utils/editor/view.js';
import { formatTimecode } from '#utils/playback/timecode.js';

export { CREDITS_ELEMENT };

/**
 * @typedef {Object} CardInfo
 * @property {number} owed - Sources the timeline owes a credit
 * @property {number} cards - Credits cards on the timeline
 * @property {boolean} stale - The cards do not say what is owed now
 */

/** @param {number} count @returns {string} `1 credit`, `4 credits` */
export const creditsWord = (count) => `${count} credit${count === 1 ? '' : 's'}`;

/**
 * How the timeline's credits card stands.
 * @param {any} [doc] - Default: the open document
 * @param {import('#utils/brand/types.js').Kit} [kit] - Default: the project's kit
 * @returns {CardInfo}
 */
export function cardInfo(doc = getDoc(), kit = currentKit()) {
  const cards = creditCards(doc).length;
  const owed = credits(doc).length;
  return { owed, cards, stale: cards > 0 && insertCredits(doc, kit) !== doc };
}

/**
 * Place the credits card after everything else — or, when it is there,
 * bring it up to date. One undo step; the cards end up selected.
 * @returns {{ clipId: string, message: string }} `clipId`: a card, '' when
 *   there is none; `message`: a sentence for a status line
 */
export function placeCreditsCard() {
  const before = getDoc();
  const had = creditCards(before).length;
  const owed = credits(before).length;
  if (!owed && !had) {
    const message =
      'Nothing on the timeline carries a credit yet. The card lists the credits of the clips — a found picture brings its own; write others in Inspector ▸ Credit.';
    return { clipId: '', message };
  }
  const next = insertCredits(before, currentKit());
  if (next === before) {
    const message = had
      ? `The credits card is up to date: ${creditsWord(owed)}`
      : 'This brand has no credits card';
    return { clipId: creditCards(before)[0]?.clip.clipId || '', message };
  }
  edit(() => next);
  const cards = creditCards(next).map(({ clip }) => clip.clipId);
  if (!cards.length)
    return { clipId: '', message: 'Nothing is owed any more: the card was taken away' };
  setSelection(cards, { expand: false });
  const fresh = newClipIds(before, next).filter((id) => cards.includes(id));
  const at = formatTimecode(findClip(next, cards[0]).clip.timelineStart, next.fps);
  const what = cards.length > 1 ? `${cards.length} credits cards` : 'the credits card';
  const message =
    fresh.length === cards.length
      ? `Added ${what} at ${at} — ${creditsWord(owed)}, filled in from the timeline`
      : `Updated ${what}: ${creditsWord(owed)}`;
  return { clipId: cards[0], message };
}
