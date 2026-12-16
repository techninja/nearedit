/**
 * The credit of a generated clip: it names the model, its licence, and
 * says plainly that the picture, the video or the voice was generated —
 * the disclosure platforms ask for, carried by the credits file and the
 * credits card like any other credit (docs/app-spec/STOCK.md).
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § In the document.
 * @module utils/generate/credit
 */

import { cleanCredit } from '#utils/stock/credit.js';

/** What a generated clip's credit names as where it is from. */
export const GENERATED_PROVIDER = 'generated';

/** What a generated work is called in the credits, by kind. */
const TITLES = Object.freeze({
  image: 'AI-generated picture',
  video: 'AI-generated video',
  speech: 'AI-generated voice',
});

/**
 * The credit of something a model made.
 * @param {{ kind?: string, model?: string, license?: string }} made - The
 *   kind, the model's name and what its licence is called, as far as known
 * @returns {import('#utils/stock/credit.js').Credit} `{ title, creator,
 *   provider: 'generated', license }` — only the parts that say something
 */
export function generatedCredit({ kind, model, license }) {
  const title = TITLES[/** @type {keyof typeof TITLES} */ (kind)] || TITLES.image;
  return cleanCredit({ title, creator: model, provider: GENERATED_PROVIDER, license });
}

/**
 * @param {any} credit - A clip's `credit`
 * @returns {boolean} True for the credit of generated media
 */
export function isGeneratedCredit(credit) {
  return credit?.provider === GENERATED_PROVIDER;
}
