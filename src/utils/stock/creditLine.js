/**
 * One credit as people expect to read it — title, creator, source, licence,
 * the form Creative Commons recommends — as plain text, as Markdown with
 * links, and as the two short lines an end card shows. Unsplash and Pexels
 * pictures are credited in the form those services ask for, NASA is named
 * as the source of its pictures. A credit with parts missing still reads.
 * Isomorphic and pure. Contract: docs/app-spec/STOCK.md § In the document.
 * @module utils/stock/creditLine
 */

import { licenseFacts } from './licenses.js';

/** @typedef {import('./credit.js').Credit} Credit */

/** Services that are credited as "Photo by … on <service>", by the id of their licence. */
const SERVICES = Object.freeze({
  unsplash: { name: 'Unsplash', home: 'https://unsplash.com/' },
  pexels: { name: 'Pexels', home: 'https://www.pexels.com/' },
});
/** Longest title an end card shows, characters. */
const CARD_TITLE = 70;
const NOBODY = 'an unnamed photographer';

/** @param {string} text @returns {string} Safe as Markdown text */
export const escaped = (text) => text.replace(/[\\`*_[\]<>]/g, '\\$&');

/** @type {(text: string, url: string|undefined, md: boolean) => string} */
const linked = (text, url, md) => {
  if (!md) return text;
  const address = url && url.replace(/\(/g, '%28').replace(/\)/g, '%29');
  return address ? `[${escaped(text)}](${address})` : escaped(text);
};

/**
 * "Photo by Annie Spratt on Unsplash", with the links the service asks for.
 * @param {Credit} credit
 * @param {keyof typeof SERVICES} id
 * @param {boolean} md
 * @returns {string}
 */
function serviceLine(credit, id, md) {
  const service = SERVICES[id];
  const who = credit.creator || NOBODY;
  if (id === 'pexels') {
    // Pexels: the credit links to the photo's page.
    const text = `Photo by ${who} on ${service.name}`;
    return md ? linked(text, credit.url, true) : [text, credit.url].filter(Boolean).join(' — ');
  }
  // Unsplash: the photographer links to their profile and "Unsplash" to Unsplash, both
  // with the referral its API terms ask for (taken from the profile's address).
  const referral = URL.canParse(credit.creatorUrl || '') ? new URL(credit.creatorUrl).search : '';
  const home = `${service.home}${referral}`;
  if (md)
    return `Photo by ${linked(who, credit.creatorUrl, true)} on ${linked(service.name, home, true)}`;
  const profile = credit.creatorUrl ? ` (${credit.creatorUrl})` : '';
  return `Photo by ${who}${profile} on ${service.name} (${home})`;
}

/**
 * The parts of a credit, written out.
 * @param {Credit} credit
 * @param {boolean} md
 * @param {boolean} links - Whether text may carry a link (Markdown)
 * @returns {{ title: string, by: string, terms: string, source: boolean }}
 *   `source`: the creator is named as the source of the work, not its author
 */
function parts(credit, md, links) {
  const facts = licenseFacts(credit.license);
  const source = facts.known && facts.id === 'nasa';
  const who = credit.creator ? linked(credit.creator, links ? credit.creatorUrl : '', md) : '';
  const title = credit.title ? `“${linked(credit.title, links ? credit.url : '', md)}”` : '';
  const by = source ? `Image: ${who || 'NASA'}` : who && `by ${who}`;
  const name = credit.license && !source ? (facts.known ? facts.name : credit.license) : '';
  const terms = name && linked(name, links ? credit.licenseUrl || facts.url : '', md);
  return { title: title || (source ? '' : who ? 'Work' : 'Untitled work'), by, terms, source };
}

/**
 * One credit as a line of text.
 * @param {Credit} credit
 * @param {{ format?: string }} [options] - `txt` (default) or `md`
 * @returns {string} `“Foggy forest” by A. Person — CC BY 4.0 — https://…`
 */
export function creditLine(credit, options = {}) {
  const md = options.format === 'md';
  const { id } = licenseFacts(credit.license);
  if (Object.hasOwn(SERVICES, id))
    return serviceLine(credit, /** @type {keyof typeof SERVICES} */ (id), md);
  const { title, by, terms, source } = parts(credit, md, true);
  const work = [title, by].filter(Boolean).join(source ? ' — ' : ' ');
  // In Markdown the title carries the link; otherwise the address is written out.
  const page = credit.url && !(md && credit.title) ? credit.url : '';
  return [work, terms, md && page ? `<${page}>` : page].filter(Boolean).join(' — ');
}

/**
 * The site a credit points at, as an end card names it: `flickr.com`.
 * @param {Credit} credit
 * @returns {string} '' without a page
 */
export function creditHost(credit) {
  if (!URL.canParse(credit.url || '')) return '';
  return new URL(credit.url).hostname.replace(/^www\./, '');
}

/**
 * One credit as an end card lists it — the work on one line, its terms and
 * the site it is from on the next. No web address: nobody can follow one
 * on a screen. A long title is cut.
 * @param {Credit} credit
 * @returns {string} `“Foggy forest” by A. Person` ⏎ `CC BY 4.0 — flickr.com`
 */
export function cardLine(credit) {
  const { id } = licenseFacts(credit.license);
  // "… on Unsplash" already says where it is from.
  if (Object.hasOwn(SERVICES, id))
    return `Photo by ${credit.creator || NOBODY} on ${SERVICES[id].name}`;
  const long = (credit.title || '').length > CARD_TITLE;
  const short = long ? `${credit.title.slice(0, CARD_TITLE - 1).trimEnd()}…` : credit.title;
  const { title, by, terms, source } = parts({ ...credit, title: short }, false, false);
  const first = source ? title : [title, by].filter(Boolean).join(' ');
  const second = [source ? by : '', terms, creditHost(credit)].filter(Boolean).join(' — ');
  return [first, second].filter(Boolean).join('\n');
}
