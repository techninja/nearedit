/**
 * What the Brand section of the Create tab says about the credits card:
 * that the one on the timeline no longer lists what is owed — with the
 * button that brings it up to date — what the last update did, and, while
 * credits are owed and no card is there, where to get one.
 * @module utils/stockUi/creditsCardParts
 */

import { html } from 'hybrids';
import { creditsWord } from './creditsCard.js';

/** What the credits tile says it does (the other tiles are typed in; this one is not). */
export const CREDITS_TILE_TITLE =
  'Add the credits card: after everything else, filled in from what the timeline owes';

/**
 * @param {import('./creditsCard.js').CardInfo} card
 * @param {(host: any, event: Event) => void} onUpdate - Handler of the update button
 * @param {string} [said] - What the last update did
 * @returns {import('hybrids').UpdateFunctionWithMethods<any>}
 */
export function creditsNotice(card, onUpdate, said = '') {
  if (card.stale)
    return html`<div class="brand-stale brand-credits" role="status">
      <p>
        <strong>The credits card</strong> no longer lists what the timeline owes
        (${creditsWord(card.owed)}).
      </p>
      <button type="button" class="btn btn-primary brand-credits-update" onclick="${onUpdate}">
        Update credits
      </button>
    </div>`;
  if (said)
    return html`<p class="brand-stale brand-stale-done brand-credits" role="status">${said}</p>`;
  if (card.owed && !card.cards)
    return html`<p class="brand-credits-hint" role="note">
      The timeline owes ${creditsWord(card.owed)}. The <strong>Credits</strong> card under Segments
      lists them at the end, and fills itself in.
    </p>`;
  return html``;
}
