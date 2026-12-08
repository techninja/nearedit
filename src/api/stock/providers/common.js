/**
 * What the provider modules share: asking a provider's API for JSON and
 * turning its refusals into plain words, reading text out of HTML, and
 * finishing a page of results — every item in the one shape, those that may
 * not be offered left out and counted.
 * @module api/stock/providers/common
 */

import { mayOffer, normalizeItem } from '#utils/stock/index.js';
import { StockError, providerError } from '../errors.js';

/**
 * @typedef {import('#utils/stock/item.js').FoundItem} FoundItem
 * @typedef {Object} Query
 * @property {string} q - The search words
 * @property {number} page - From 1
 * @property {''|'wide'|'tall'|'square'} orientation
 * @property {import('#utils/stock/offer.js').Offer} offer - What the search is widened by
 * @typedef {Object} Found
 * @property {FoundItem[]} items
 * @property {number} page
 * @property {number} pages
 * @property {number} total - What the provider has for these words
 * @property {number} hidden - Results of this page left out: licence or shape
 * @typedef {Object} Picked
 * @property {FoundItem} item
 * @property {{ url: string, width?: number, bytes?: number }[]} files - Renditions, best first
 * @property {{ url: string, headers: Record<string, string> }} [used] - What to ask
 *   once the picture was copied, where the provider wants to be told
 * @typedef {Object} Ctx
 * @property {import('../outbound.js').Outbound} outbound
 * @property {{ unsplashKey: string, unsplashApp: string, pexelsKey: string }} config
 * @typedef {Object} Provider
 * @property {string} id
 * @property {string} name
 * @property {boolean} needsKey
 * @property {string[]} kinds - What it has: `image`
 * @property {string} home - Its site
 * @property {string} note - What a person is told beside its results
 * @property {string[]} hosts - Where its API is
 * @property {string} [limit] - What is known about how much it may be asked
 * @property {(config: Ctx['config']) => string} missing - Why it cannot be used; '' when it can
 * @property {(query: Query, ctx: Ctx) => Promise<Found>} search
 * @property {(id: string, ctx: Ctx) => Promise<Picked>} pick
 */

/** Results asked for at a time: what every provider gives without a key or an account. */
export const PER_PAGE = 20;
/** Widest rendition worth copying into a project, pixels. */
export const WIDEST = 3840;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * The text of a piece of HTML: tags gone, entities read.
 * @param {unknown} html
 * @returns {string}
 */
export function plainText(html) {
  if (typeof html !== 'string') return '';
  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole;
      const code =
        name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** @param {number} width @param {number} height @returns {''|'wide'|'tall'|'square'} */
export function shapeOf(width, height) {
  if (!(width > 0 && height > 0)) return '';
  const ratio = width / height;
  return ratio > 1.15 ? 'wide' : ratio < 0.87 ? 'tall' : 'square';
}

/**
 * What a provider said when it refused, when it said anything readable.
 * @param {import('../outbound.js').Fetched} answer
 * @returns {string}
 */
function wordsOf(answer) {
  const text = answer.body.toString('utf8', 0, 2000);
  try {
    const data = JSON.parse(text);
    const said = data?.detail ?? data?.error ?? data?.reason ?? data?.errors ?? data?.error?.info;
    return Array.isArray(said) ? said.join('; ') : typeof said === 'string' ? said : '';
  } catch {
    // Not JSON: a few plain words are worth passing on, a page of markup is not.
    return /^\s*</.test(text) ? '' : text;
  }
}

/**
 * Ask a provider's API.
 * @param {Ctx} ctx
 * @param {Provider} provider
 * @param {string} url
 * @param {Record<string, string>} [headers]
 * @returns {Promise<any>} The JSON it answered
 * @throws {StockError} For anything but a 200 with JSON, in plain words
 */
export async function askJson(ctx, provider, url, headers = {}) {
  const answer = await ctx.outbound.request(url, {
    hosts: provider.hosts,
    headers: { Accept: 'application/json', ...headers },
  });
  if (answer.status !== 200) {
    const retryAfter = Number(answer.headers['retry-after']) || 0;
    const facts = { retryAfter, said: wordsOf(answer), keyed: provider.needsKey };
    throw providerError(provider.name, answer.status, { ...facts, limit: provider.limit });
  }
  try {
    return JSON.parse(answer.body.toString('utf8'));
  } catch {
    throw new StockError(502, `${provider.name} answered something that is not JSON.`);
  }
}

/**
 * Finish a page of results.
 * @param {any[]} raw - Items as a provider module made them (`normalizeItem` reads them)
 * @param {Query} query
 * @param {{ page?: number, pages?: number, total?: number, shaped?: boolean }} facts -
 *   `shaped`: the provider already chose by orientation
 * @returns {Found}
 */
export function finish(raw, query, facts) {
  const all = raw.map(normalizeItem).filter((item) => item !== null);
  const items = all.filter((item) => {
    if (!mayOffer(item.license, query.offer)) return false;
    const shape = shapeOf(item.width, item.height);
    return facts.shaped || !query.orientation || !shape || shape === query.orientation;
  });
  const total = Math.max(0, Math.round(Number(facts.total) || 0));
  return {
    items,
    page: facts.page || query.page,
    pages: Math.max(0, Math.round(Number(facts.pages) || 0)),
    total,
    hidden: raw.length - items.length,
  };
}
