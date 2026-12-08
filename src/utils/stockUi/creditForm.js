/**
 * The inspector's Credit group as data: the rows of its form, what the
 * selected clips hold in each (a value they share, or "mixed"), reading a
 * licence a person typed — `CC BY 4.0`, a Creative Commons address, or
 * words of their own — and the edit one changed field makes. Pure and
 * isomorphic. Contract: docs/app-spec/STOCK.md § In the document.
 * @module utils/stockUi/creditForm
 */

import { setCredit } from '#utils/edl/credit.js';
import { findClip } from '#utils/edl/query.js';
import { ccLicenseId, licenseFacts, licenseFromUrl } from '#utils/stock/licenses.js';

/** @typedef {import('#utils/stock/credit.js').Credit} Credit */

/**
 * @typedef {Object} CreditRow
 * @property {keyof Credit} name
 * @property {string} label
 * @property {string} hint - What belongs there
 * @property {boolean} [link] - A web address: shown with a way to open it
 * @property {boolean} [more] - Under "More", not among the first four
 */

/** @type {readonly CreditRow[]} The form, in reading order: title, creator, source, licence. */
export const CREDIT_ROWS = Object.freeze([
  { name: 'title', label: 'Title', hint: 'What the work is called' },
  { name: 'creator', label: 'Creator', hint: 'Who made it' },
  { name: 'url', label: 'Source', hint: 'https:// — the page of the work', link: true },
  { name: 'license', label: 'Licence', hint: 'CC BY 4.0, Used with permission…' },
  { name: 'creatorUrl', label: 'Creator’s page', hint: 'https://', link: true, more: true },
  { name: 'licenseUrl', label: 'Licence terms', hint: 'https://', link: true, more: true },
  { name: 'provider', label: 'Found on', hint: 'A site or a collection', more: true },
]);

/** Licences offered while typing; anything else may be written. */
export const LICENSE_CHOICES = Object.freeze([
  ...['CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC0 1.0', 'Public domain'],
  ...['Used with permission', 'Licensed', 'All rights reserved — used with permission'],
]);

/**
 * Read a licence a person typed.
 * @param {string} text - `CC BY 4.0`, `cc-by-sa`, `CC0`, a Creative Commons address, or any words
 * @returns {string} The id of a licence NearEdit knows, otherwise the words as written
 */
export function readLicense(text) {
  const words = String(text ?? '').trim();
  const key = words.toLowerCase().replace(/[\s_]+/g, '-');
  if (licenseFacts(key).known) return key;
  if (/^cc-?0$|^cc-zero$/.test(key)) return 'cc0-1.0';
  if (/^(public-domain-mark|pdm)$/.test(key)) return 'pdm-1.0';
  const kind = /^cc-(by(?:-nc)?(?:-sa|-nd)?)$/.exec(key);
  if (kind) return ccLicenseId(kind[1]);
  return licenseFromUrl(words) || words;
}

/**
 * A licence as the form shows it: its plain name when NearEdit knows it.
 * @param {string|undefined} license
 * @returns {string}
 */
export function shownLicense(license) {
  const facts = licenseFacts(license);
  return facts.known ? facts.name : license || '';
}

/**
 * A credit with one field changed, as `setCredit` takes it.
 * @param {Credit|undefined} credit
 * @param {string} name - A field of `CREDIT_ROWS`
 * @param {string} value - What the field holds now; '' takes the part away
 * @returns {Record<string, string>}
 */
export function changedCredit(credit, name, value) {
  /** @type {Record<string, string>} */
  const next = { ...credit };
  const text = name === 'license' ? readLicense(value) : String(value ?? '').trim();
  if (text) next[name] = text;
  else delete next[name];
  // The terms of another Creative Commons licence are not the terms of this one.
  const linked = licenseFromUrl(next.licenseUrl);
  if (name === 'license' && linked && linked !== next.license) delete next.licenseUrl;
  return next;
}

/**
 * Change one field of the credit of clips — each keeps its other parts.
 * A credit that then names no title, creator, licence or page is removed.
 * @param {import('#utils/edl/types.js').Edl} edl
 * @param {string[]} clipIds
 * @param {string} name
 * @param {string} value
 * @returns {import('#utils/edl/types.js').Edl}
 */
export function setCreditField(edl, clipIds, name, value) {
  return clipIds.reduce((doc, clipId) => {
    const found = findClip(doc, clipId);
    return found ? setCredit(doc, [clipId], changedCredit(found.clip.credit, name, value)) : doc;
  }, edl);
}

/**
 * What the selected clips hold in each field of the form.
 * @param {{ clip: any }[]} refs - The selection
 * @returns {Record<string, { value: string, mixed: boolean }>} `mixed`: the
 *   clips differ; the value is then ''
 */
export function creditFields(refs) {
  /** @type {Record<string, { value: string, mixed: boolean }>} */
  const fields = {};
  for (const { name } of CREDIT_ROWS) {
    const values = new Set(refs.map((ref) => ref.clip.credit?.[name] || ''));
    const [value = ''] = values;
    fields[name] = values.size > 1 ? { value: '', mixed: true } : { value, mixed: false };
  }
  return fields;
}
