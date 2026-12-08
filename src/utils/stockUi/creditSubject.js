/**
 * What the inspector's Credit group is about: the selected clips, what
 * they hold in each field, the licence's mark, and the plain line that
 * says whether the credit is a must — and, for a clip that plays a file
 * with a known source but carries no credit, the credit that can be put
 * back. Pure and isomorphic.
 * @module utils/stockUi/creditSubject
 */

import { isElementClip } from '#utils/brand/clip.js';
import { creditFromSource } from '#utils/stock/credit.js';
import { licenseFacts } from '#utils/stock/licenses.js';
import { creditFields } from './creditForm.js';
import { licenseMark } from './licenseMarks.js';

/**
 * @typedef {Object} CreditSubject
 * @property {string[]} clipIds - The clips the form edits
 * @property {number} credited - How many of them carry a credit
 * @property {Record<string, { value: string, mixed: boolean }>} fields
 * @property {import('./licenseMarks.js').LicenseMark|null} mark - Of the
 *   licence the credited clips share; null when they differ or none has a credit
 * @property {'none'|'required'|'free'|'mixed'} standing
 * @property {string} line - Whether the credit is a must, in a sentence
 * @property {string[]} asks - What the licence asks for beyond a credit
 * @property {string[]} restorable - Clips without a credit whose file names a source
 */

/**
 * The line that says whether a credit is a must.
 * @param {string} license - As the clip holds it
 * @returns {{ standing: 'required'|'free', line: string, asks: string[] }}
 */
export function creditStanding(license) {
  const facts = licenseFacts(license);
  const gives = 'The credits file and the credits card give it.';
  /** @type {string[]} */
  const asks = [];
  if (!facts.known) {
    const line = license
      ? `NearEdit cannot read “${license}” as a licence: the credit is treated as required. ${gives}`
      : `No licence is named: the credit is treated as required. ${gives}`;
    return { standing: 'required', line, asks };
  }
  if (facts.shareAlike)
    asks.push('Share alike: the finished video has to be published under the same licence.');
  if (facts.nonCommercial) asks.push('Non-commercial: the video may not be used to earn money.');
  if (facts.noDerivatives)
    asks.push('No derivatives: the work may not be cropped, moved over or changed.');
  if (!facts.attribution) {
    const line = `${facts.name}: no credit is required. This one is given all the same.`;
    return { standing: 'free', line, asks };
  }
  const line = `This credit is required by ${facts.name}. ${gives}`;
  return { standing: 'required', line, asks };
}

/**
 * @param {{ refs?: { clip: any, track: any }[] }} model - The inspector's model
 * @param {(file: string) => any} [sourceOf] - The `source` of a media file, when it has one
 * @returns {CreditSubject|null} null when no clip that can carry a credit is selected
 */
export function creditSubject(model, sourceOf = () => null) {
  // A credits card lists the credits; it does not owe one.
  const refs = (model.refs || []).filter((ref) => !isElementClip(ref.clip));
  if (!refs.length) return null;
  const withCredit = refs.filter((ref) => ref.clip.credit);
  const fields = creditFields(refs);
  const restorable = refs
    .filter(
      ({ clip }) => !clip.credit && clip.sourceFile && creditFromSource(sourceOf(clip.sourceFile)),
    )
    .map((ref) => ref.clip.clipId);
  const base = { clipIds: refs.map((ref) => ref.clip.clipId), credited: withCredit.length };
  if (!withCredit.length) {
    const line =
      'Write one for anything that asks for it — a friend’s photograph, licensed music. It goes into the credits file and the credits card.';
    return { ...base, fields, mark: null, standing: 'none', line, asks: [], restorable };
  }
  const licenses = new Set(withCredit.map((ref) => ref.clip.credit.license || ''));
  if (licenses.size > 1 || withCredit.length < refs.length) {
    const must = withCredit.filter((ref) => licenseFacts(ref.clip.credit.license).attribution);
    const line = `${withCredit.length} of ${refs.length} selected clips carry a credit; ${must.length} of them ${must.length === 1 ? 'is' : 'are'} required.`;
    return { ...base, fields, mark: null, standing: 'mixed', line, asks: [], restorable };
  }
  const [license] = licenses;
  return { ...base, fields, mark: licenseMark(license), ...creditStanding(license), restorable };
}
