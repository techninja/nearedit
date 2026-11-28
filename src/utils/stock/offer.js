/**
 * What a search offers. By default only what may be used in a video that
 * is edited and may earn money: the public domain, CC0, CC BY and the
 * providers' own licences. CC BY-SA and the non-commercial licences can be
 * switched in; a licence that forbids changes never is — cropping and
 * moving over a picture changes it — and neither is one NearEdit cannot
 * read. Isomorphic and pure. Contract: docs/app-spec/STOCK.md § Licences.
 * @module utils/stock/offer
 */

import { licenseFacts } from './licenses.js';

/**
 * What a search may be widened by. By default it offers only what may be
 * used in a video that is edited and may earn money.
 * @typedef {Object} Offer
 * @property {boolean} [shareAlike] - Also CC BY-SA: the video then carries that licence
 * @property {boolean} [nonCommercial] - Also non-commercial licences
 */

/**
 * Read `licenses=` of a search: `sa`, `nc`, both, or nothing.
 * @param {unknown} text - `sa,nc`; `share-alike` and `non-commercial` are read too
 * @returns {Required<Offer>}
 */
export function readOffer(text) {
  const words = String(typeof text === 'string' ? text : '')
    .toLowerCase()
    .split(/[\s,]+/);
  const has = (/** @type {string[]} */ ...names) => names.some((name) => words.includes(name));
  return { shareAlike: has('sa', 'share-alike'), nonCommercial: has('nc', 'non-commercial') };
}

/**
 * Whether a picture under this licence may be shown in a search. A licence
 * that forbids changes never is — cropping and moving over a picture
 * changes it — and neither is one NearEdit cannot read.
 * @param {unknown} id
 * @param {Offer} [offer]
 * @returns {boolean}
 */
export function mayOffer(id, offer = {}) {
  const facts = licenseFacts(id);
  if (!facts.known || facts.noDerivatives) return false;
  if (facts.shareAlike && !offer.shareAlike) return false;
  return !facts.nonCommercial || offer.nonCommercial === true;
}

/**
 * The Creative Commons licences a search offers, as a provider's filter
 * wants them.
 * @param {Offer} [offer]
 * @returns {string[]} `['by']`, with `by-sa`, `by-nc`, `by-nc-sa` when switched in
 */
export function ccKindsOffered(offer = {}) {
  return ['by', 'by-sa', 'by-nc', 'by-nc-sa'].filter((kind) => mayOffer(`cc-${kind}-4.0`, offer));
}
