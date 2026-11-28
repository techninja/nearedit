/**
 * Wikimedia Commons — free licences and the public domain, through the
 * MediaWiki Action API (https://www.mediawiki.org/wiki/API:Imageinfo,
 * API:Etiquette, read 2026-11). No key. Its rules: a descriptive
 * User-Agent — with a contact in it a client may ask 200 times a minute,
 * without one 10; requests one after the other; thumbnails only in its
 * standard widths (330 for results, 3840 for the file), taken from the API
 * and never built by hand; the creator is credited, not the uploader, with
 * the licence. Commons does not vouch for its licence data, and other
 * rights (people shown, trademarks) are the user's to check. The API cannot
 * choose by licence: what may not be offered is left out here and counted.
 * @module api/stock/providers/wikimedia
 */

import { licenseFacts, licenseFromUrl, normalizeItem } from '#utils/stock/index.js';
import { StockError } from '../errors.js';
import { PER_PAGE, WIDEST, askJson, finish, plainText } from './common.js';

const API = 'https://commons.wikimedia.org/w/api.php';
const THUMB = 330;
/** The deepest a search may be paged. */
const DEEPEST = 10_000;
const FIELDS = ['ObjectName', 'Artist', 'LicenseShortName', 'License', 'LicenseUrl'];

/** @param {number} width - A standard thumbnail width @returns {Record<string, string>} */
const imageInfo = (width) => ({
  ...{ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo' },
  ...{ iiprop: 'url|size|mime|extmetadata', iiurlwidth: String(width) },
  ...{ iiextmetadatalanguage: 'en', iiextmetadatafilter: FIELDS.join('|') },
});

/**
 * @param {Record<string, { value?: unknown }>} meta - `extmetadata`
 * @returns {string} A licence id
 */
function licenseOf(meta) {
  const named = String(meta.License?.value || '').toLowerCase();
  if (named === 'cc0') return 'cc0-1.0';
  if (named === 'pd' || /^pd-|^public domain$/.test(named)) return 'public-domain';
  const byUrl = licenseFromUrl(meta.LicenseUrl?.value);
  if (byUrl) return byUrl;
  return licenseFacts(named).known ? named : named || 'unknown';
}

/** @param {any} page - A page of the API with its `imageinfo` @returns {Record<string, any>|null} */
function toItem(page) {
  const info = page?.imageinfo?.[0];
  if (!info) return null;
  const meta = info.extmetadata || {};
  const artist = typeof meta.Artist?.value === 'string' ? meta.Artist.value : '';
  const link = /href="((?:https?:)?\/\/[^"]+)"/i.exec(artist)?.[1] || '';
  const named = String(page.title || '')
    .replace(/^File:/, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '');
  return {
    ...{ provider: 'wikimedia', id: String(page.pageid) },
    ...{ title: plainText(meta.ObjectName?.value) || named, creator: plainText(artist) },
    ...{ creatorUrl: link.startsWith('//') ? `https:${link}` : link.replace(/&amp;/g, '&') },
    ...{ pageUrl: info.descriptionurl, thumbUrl: info.thumburl },
    ...{ width: info.width, height: info.height, license: licenseOf(meta) },
    licenseUrl: String(meta.LicenseUrl?.value || '').replace(/^http:/, 'https:'),
  };
}

/** @type {import('./common.js').Provider} */
const wikimedia = {
  ...{ id: 'wikimedia', name: 'Wikimedia Commons', needsKey: false, kinds: ['image'] },
  home: 'https://commons.wikimedia.org/',
  note: 'Wikimedia does not vouch for the licence shown, and people or trademarks in a picture can have rights of their own. Wikimedia asks applications for a contact: set STOCK_USER_AGENT, and it allows far more searches a minute.',
  hosts: ['commons.wikimedia.org'],
  limit: 'Without a contact in STOCK_USER_AGENT Wikimedia allows about 10 requests a minute.',
  missing: () => '',

  async search(query, ctx) {
    const offset = (query.page - 1) * PER_PAGE;
    if (offset >= DEEPEST) return finish([], query, { pages: DEEPEST / PER_PAGE });
    const params = new URLSearchParams({
      ...imageInfo(THUMB),
      ...{ generator: 'search', gsrsearch: `${query.q} filetype:bitmap`, gsrnamespace: '6' },
      ...{ gsrlimit: String(PER_PAGE), gsroffset: String(offset), gsrinfo: 'totalhits' },
    });
    const data = await askJson(ctx, wikimedia, `${API}?${params}`);
    if (data?.error)
      throw new StockError(502, 'Wikimedia Commons refused the search.', {
        detail: String(data.error.info || ''),
      });
    const pages = [...(data?.query?.pages || [])].sort((a, b) => a.index - b.index);
    const total = Math.min(Number(data?.query?.searchinfo?.totalhits) || pages.length, DEEPEST);
    const facts = { total, pages: Math.ceil(total / PER_PAGE) };
    return finish(pages.map(toItem).filter(Boolean), query, facts);
  },

  async pick(id, ctx) {
    if (!/^\d{1,12}$/.test(id)) throw new StockError(400, 'That is not the id of a Commons file.');
    const params = new URLSearchParams({ ...imageInfo(WIDEST), pageids: id });
    const data = await askJson(ctx, wikimedia, `${API}?${params}`);
    const page = data?.query?.pages?.[0];
    const item = normalizeItem(toItem(page));
    const info = page?.imageinfo?.[0];
    if (!item || !info?.url) throw new StockError(404, 'Wikimedia Commons has no such picture.');
    // The rendition at most 3840 wide — a JPEG or PNG also of a TIFF or an SVG — then the original.
    const files = [
      ...(info.thumburl ? [{ url: info.thumburl, width: Number(info.thumbwidth) || 0 }] : []),
      { url: info.url, width: Number(info.width) || 0, bytes: Number(info.size) || 0 },
    ];
    return { item, files };
  },
};

export default wikimedia;
