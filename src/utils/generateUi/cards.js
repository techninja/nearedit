/**
 * Stand-in cards, kept drawn: a generated clip that has no take at all, or
 * whose card shows earlier words, gets the card of its description — at
 * once and at no cost, so this is the one thing about a generated clip
 * that happens by itself. Each description is asked for once; a card that
 * could not be drawn is asked for again only when somebody asks.
 * @module utils/generateUi/cards
 */

import { groupNeeds } from './needs.js';

/** @typedef {import('./needs.js').Need} Need */

/**
 * @param {Pick<import('./flight.js').LifecycleDeps, 'card'|'attach'>} deps
 * @param {() => boolean} stopped
 * @returns {{ check: (needs: Need[]) => void, retry: () => void }} `check`:
 *   draw what is missing; `retry`: let what failed be asked for again
 */
export function createCards(deps, stopped) {
  /** @type {Map<string, 'asking'|'done'|'failed'>} By what the card is of */
  const cards = new Map();

  /**
   * @param {string} key
   * @param {Need} need
   */
  function draw(key, need) {
    cards.set(key, 'asking');
    Promise.resolve()
      .then(() => deps.card(need))
      .then((made) => (stopped() ? undefined : deps.attach(made)))
      .then(
        () => cards.has(key) && cards.set(key, 'done'),
        (err) => {
          console.warn('[generate] no stand-in card:', err?.message || err);
          if (cards.has(key)) cards.set(key, 'failed');
        },
      );
  }

  return {
    check(needs) {
      const wanted = groupNeeds(needs.filter((need) => need.card));
      for (const key of [...cards.keys()]) if (!wanted.has(key)) cards.delete(key);
      for (const [key, [need]] of wanted) if (!cards.has(key)) draw(key, need);
    },
    retry() {
      for (const [key, state] of [...cards]) if (state === 'failed') cards.delete(key);
    },
  };
}
