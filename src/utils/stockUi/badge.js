/**
 * The "Credit" badge on timeline clips: a clip that carries a credit shows
 * it — a found picture, or anything a person wrote a credit for — and its
 * sentence says what the credit is. It turns into a warning for the two
 * things only a person can put right: a credit that names neither a title
 * nor a creator under a licence that asks for them, and a clip that plays
 * a file whose licence asks for a credit and carries none (it was removed).
 * Registered with the timeline's badge registry; importing this module is
 * what switches it on.
 * @module utils/stockUi/badge
 */

import { getMediaItem, onLibraryChange } from '#utils/media/library.js';
import { creditLine } from '#utils/stock/creditLine.js';
import { licenseFacts } from '#utils/stock/licenses.js';
import { badgesChanged, registerClipBadge } from '#utils/timeline/badges.js';

/** @typedef {import('#utils/timeline/badges.js').ClipBadge} ClipBadge */

const ID = 'credit';
const WHERE = 'see Inspector ▸ Credit';

/**
 * What is wrong with the credit of a clip, as `nearedit validate` words it.
 * @param {import('#utils/stock/credit.js').Credit|undefined} credit
 * @param {any} [source] - Where the clip's file came from, when it says
 * @returns {string} A sentence; '' when nothing is
 */
export function creditGap(credit, source) {
  if (!credit) {
    const facts = source ? licenseFacts(source.license) : null;
    if (!facts?.attribution) return '';
    const what = source.title ? `“${source.title}”` : 'This file';
    const terms = facts.known ? facts.name : source.license || 'a licence that is not named';
    return `${what} is under ${terms}, which asks for a credit, and the clip carries none`;
  }
  const facts = licenseFacts(credit.license);
  if (facts.known && facts.attribution && !credit.creator && !credit.title)
    return `The credit names neither a title nor a creator, and ${facts.name} asks for them`;
  return '';
}

/**
 * The badge of a clip.
 * @param {any} clip
 * @param {any} [source] - The `source` of the clip's media file, when it has one
 * @returns {ClipBadge|null} null for a clip that owes nothing and says nothing
 */
export function creditBadge(clip, source) {
  const credit = clip?.credit;
  const gap = creditGap(credit, source);
  if (gap) return { id: ID, text: 'Credit !', tone: 'warn', title: `${gap} — ${WHERE}` };
  if (!credit) return null;
  return { id: ID, text: 'Credit', tone: 'on', title: `Credit: ${creditLine(credit)}` };
}

registerClipBadge((clip) =>
  // Most clips have neither: nothing more is looked at.
  creditBadge(clip, clip.credit || !clip.sourceFile ? null : getMediaItem(clip.sourceFile)?.source),
);
// A picture that was just copied in, or a reloaded list, changes what a clip's file says.
onLibraryChange(badgesChanged);
