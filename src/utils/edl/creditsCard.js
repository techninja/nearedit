/**
 * The credits card: the end card of a timeline, made from what the
 * timeline owes. It is the `credits` element of the project's brand kit —
 * a heading and one line a credit — placed after everything else; more
 * credits than one card holds go on further cards, evenly shared. Asked
 * again it brings the cards that are there up to date, wherever they were
 * moved to, adds or removes cards as the number of credits asks for, and
 * takes them away when nothing is owed any more.
 * Isomorphic and pure. Contract: docs/app-spec/STOCK.md § Where the credits go.
 * @module utils/edl/creditsCard
 */

import { isElementClip } from '#utils/brand/clip.js';
import { resolveElement } from '#utils/brand/element/resolve.js';
import { credits } from '#utils/stock/credits.js';
import { cardLine } from '#utils/stock/creditLine.js';
import { insertElement, updateElementSlots } from './elementClip.js';
import { allClips, timelineDuration } from './query.js';
import { rippleDelete } from './ripple.js';
import { newClipIds } from './selection.js';

/** @typedef {import('./types.js').Edl} Edl */

/** The element a credits card is an instance of. */
export const CREDITS_ELEMENT = 'credits';
const ROW = /^c\d+$/;

/**
 * @param {Edl} edl
 * @returns {import('./types.js').ClipRef[]} The credits cards of a timeline, in time order
 */
export function creditCards(edl) {
  return allClips(edl)
    .filter(({ clip }) => isElementClip(clip) && clip.element.id === CREDITS_ELEMENT)
    .sort((a, b) => a.clip.timelineStart - b.clip.timelineStart);
}

/**
 * Share lines between cards: as few cards as hold them, about equally full.
 * @param {string[]} lines
 * @param {number} most - Lines one card holds
 * @returns {string[][]}
 */
export function creditPages(lines, most) {
  const count = Math.ceil(lines.length / Math.max(1, most));
  const each = Math.ceil(lines.length / Math.max(1, count));
  return Array.from({ length: count }, (_, i) => lines.slice(i * each, (i + 1) * each));
}

/** @param {number} rows @returns {number} Seconds a card with that many credits is held */
export const cardSeconds = (rows) => Math.min(12, Math.max(4, 2.5 + rows * 1.2));

/**
 * Place the credits card, or bring the one that is there up to date.
 * @param {Edl} edl
 * @param {import('#utils/brand/types.js').Kit} kit - An effective kit
 *   (`resolveKit`); every complete kit has a `credits` element
 * @param {{ title?: string, note?: string }} [options] - The heading
 *   (`Credits`) and a note under the list. Given, they are written on every
 *   card; left out, cards that are there keep what a person wrote
 * @returns {Edl} The same document when nothing is owed and no card is
 *   there, when the cards already say it, or when the kit has no `credits`
 *   element. Find new cards with `newClipIds(before, after)`
 */
export function insertCredits(edl, kit, options = {}) {
  const cards = creditCards(edl);
  // What the cards themselves hold decides how many credits one takes.
  const design = cards[0]?.clip.element.design || resolveElement(kit, CREDITS_ELEMENT);
  const rows = (design?.slots || []).filter((name) => ROW.test(name));
  if (!rows.length) return edl;
  const pages = creditPages(credits(edl).map(cardLine), rows.length);
  const said = {
    ...(typeof options.title === 'string' && { title: options.title }),
    ...(typeof options.note === 'string' && { note: options.note }),
  };
  const slotsOf = (/** @type {string[]} */ page) => ({
    ...said,
    ...Object.fromEntries(rows.map((name, i) => [name, page[i] || ''])),
  });
  let doc = edl;
  pages.slice(0, cards.length).forEach((page, i) => {
    doc = updateElementSlots(doc, cards[i].clip.clipId, slotsOf(page));
  });
  if (cards.length > pages.length) {
    const extra = cards.slice(pages.length).map(({ clip }) => clip.clipId);
    return rippleDelete(doc, extra, { scope: 'all' });
  }
  // New cards follow the last one there, or the end of the timeline.
  const first = cards[0]?.clip.element.slots || {};
  let time = cards.length ? cards[cards.length - 1].clip.timelineEnd : timelineDuration(doc);
  for (const page of pages.slice(cards.length)) {
    const slots = { title: first.title ?? 'Credits', note: first.note ?? '', ...slotsOf(page) };
    const duration = cardSeconds(page.length);
    const next = insertElement(doc, kit, CREDITS_ELEMENT, slots, { time, duration });
    const [id] = newClipIds(doc, next);
    if (!id) break;
    time = allClips(next).find(({ clip }) => clip.clipId === id).clip.timelineEnd;
    doc = next;
  }
  return doc;
}
