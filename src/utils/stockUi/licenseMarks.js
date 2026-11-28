/**
 * A licence at a glance: the short mark a result, a file or a clip wears
 * — `CC BY`, `CC0`, `Public domain`, `NASA` — with the tone that says how
 * much it asks for, and the plain sentence shown on hover and focus: what
 * a video that uses the picture owes. The facts are `licenseFacts`; here
 * they are put into words. Pure and isomorphic.
 * @module utils/stockUi/licenseMarks
 */

import { licenseFacts } from '#utils/stock/licenses.js';

/**
 * @typedef {Object} LicenseMark
 * @property {string} text - The mark: `CC BY-SA`, `CC0`, `Public domain`
 * @property {'free'|'credit'|'care'|'unknown'} tone - Owes nothing; owes a
 *   credit; asks for more than a credit; cannot be read
 * @property {string} name - The licence's full plain name, `CC BY-SA 4.0`
 * @property {string} url - Its terms; '' when there are none to link
 * @property {string} sentence - What it asks for, in a sentence or two
 */

/** What the two licence switches of a search mean when they are on. */
export const SWITCHES = Object.freeze({
  shareAlike: {
    label: 'Share alike',
    means:
      'Also shows CC BY-SA pictures. Use one, and the finished video has to be published under the same licence.',
  },
  nonCommercial: {
    label: 'Non-commercial',
    means:
      'Also shows non-commercial pictures. A video that uses one may not be used to earn money.',
  },
});

const SHORT = { 'public-domain': 'Public domain', 'pdm-1.0': 'Public domain', 'cc0-1.0': 'CC0' };
const OWN = { nasa: 'NASA', unsplash: 'Unsplash', pexels: 'Pexels' };

/** @param {unknown} id @returns {string} The words of a licence as they were written */
const written = (id) => (typeof id === 'string' ? id.trim() : '');

/**
 * @param {import('#utils/stock/licenses.js').LicenseFacts} facts
 * @param {string} words - The licence as written, for one NearEdit does not know
 * @returns {string} The mark's text
 */
function shortName(facts, words) {
  if (!facts.known) return words || 'No licence named';
  if (SHORT[facts.id] || OWN[facts.id]) return SHORT[facts.id] || OWN[facts.id];
  // `CC BY-SA 4.0` → `CC BY-SA`: the version is in the sentence.
  return facts.name.replace(/\s\d\.\d.*$/, '');
}

/**
 * What a licence asks for, in plain sentences.
 * @param {unknown} id - A licence id (`licenseFacts`), or words of one's own
 * @returns {string}
 */
export function licenseSentence(id) {
  const facts = licenseFacts(id);
  if (!facts.known) {
    return written(id)
      ? `“${written(id)}” is not a licence NearEdit can read: check what it asks for. The credit is treated as required.`
      : 'No licence is named. The credit is treated as required.';
  }
  const asks = [
    facts.attribution
      ? 'Asks for a credit — NearEdit keeps it with the clip and writes it into the credits.'
      : 'Free to use and change. No credit is owed; one is kept all the same.',
  ];
  if (facts.shareAlike)
    asks.push('Share alike: the finished video has to be published under the same licence.');
  if (facts.nonCommercial)
    asks.push('Non-commercial: the video may not be used to earn money.');
  if (facts.noDerivatives)
    asks.push('No derivatives: it may not be cropped, moved over or changed.');
  if (facts.note) asks.push(facts.note);
  return `${facts.name}. ${asks.join(' ')}`;
}

/**
 * The mark of a licence.
 * @param {unknown} id
 * @returns {LicenseMark}
 */
export function licenseMark(id) {
  const facts = licenseFacts(id);
  const more = facts.shareAlike || facts.nonCommercial || facts.noDerivatives;
  /** @type {LicenseMark['tone']} */
  const tone = !facts.known ? 'unknown' : more ? 'care' : facts.attribution ? 'credit' : 'free';
  return {
    text: shortName(facts, written(id)),
    tone,
    name: facts.known ? facts.name : written(id),
    url: facts.url,
    sentence: licenseSentence(id),
  };
}

/**
 * Whether a licence makes the credit a must: every licence that asks for
 * attribution, and any that is not known or not named.
 * @param {unknown} id
 * @returns {boolean}
 */
export const creditRequired = (id) => licenseFacts(id).attribution;
