/**
 * NASA's image library (https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf,
 * v1.22, read 2026-11): `GET /search` on images-api.nasa.gov, no key. NASA's
 * media guidelines: its pictures are generally not under copyright, NASA
 * is named as their source, and nothing may suggest that NASA endorses a
 * product or a service; pictures that belong to someone else are marked
 * in words, with the holder's name — a result whose credit or description
 * mentions a copyright is therefore not offered. A result carries its
 * renditions with their sizes; the largest up to 3840 wide is the file.
 * @module api/stock/providers/nasa
 */

import { normalizeItem } from '#utils/stock/index.js';
import { StockError } from '../errors.js';
import { PER_PAGE, WIDEST, askJson, finish } from './common.js';

const API = 'https://images-api.nasa.gov/search';
/** The API answers no result past this one. */
const DEEPEST = 10_000;
/** Words by which a picture that is somebody else's is marked. */
const OWNED = /©|\(c\)|copyright|all rights reserved|getty\s?images|shutterstock|courtesy of/i;
const PICTURE = /\.(jpe?g|png)$/i;

/** @param {any} entry - An item of the collection @returns {any[]} Its picture renditions */
const renditions = (entry) =>
  (Array.isArray(entry?.links) ? entry.links : []).filter(
    (link) => link?.render === 'image' && typeof link.href === 'string',
  );

/** @param {any} entry @returns {Record<string, any>|null} */
function toItem(entry) {
  const data = entry?.data?.[0];
  if (!data?.nasa_id || data.media_type !== 'image') return null;
  const links = renditions(entry);
  const whole = links.find((link) => link.rel === 'canonical') || {};
  const small = links.find((link) => link.rel === 'preview') || links[0] || {};
  const by = String(data.photographer || data.secondary_creator || '').trim();
  const owned = OWNED.test(`${by} ${data.secondary_creator || ''} ${data.description || ''}`);
  const creator = by
    ? /^nasa\b/i.test(by)
      ? by
      : `NASA/${by}`
    : `NASA${data.center ? `/${data.center}` : ''}`;
  return {
    ...{ provider: 'nasa', id: data.nasa_id, title: data.title, creator: owned ? by : creator },
    pageUrl: `https://images.nasa.gov/details/${encodeURIComponent(data.nasa_id)}`,
    ...{ thumbUrl: small.href, width: whole.width, height: whole.height },
    ...{ license: owned ? 'unknown' : 'nasa' },
    licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
  };
}

/** @type {import('./common.js').Provider} */
const nasa = {
  ...{ id: 'nasa', name: 'NASA', needsKey: false, kinds: ['image'] },
  home: 'https://images.nasa.gov/',
  note: 'NASA pictures are generally not under copyright. Name NASA as the source, and do not suggest that NASA endorses anything. People who are shown keep their own rights.',
  hosts: ['images-api.nasa.gov'],
  missing: () => '',

  async search(query, ctx) {
    if ((query.page - 1) * PER_PAGE >= DEEPEST) return finish([], query, {});
    const params = new URLSearchParams({
      ...{ q: query.q, media_type: 'image', page: String(query.page) },
      page_size: String(PER_PAGE),
    });
    const { collection } = (await askJson(ctx, nasa, `${API}?${params}`)) || {};
    const items = Array.isArray(collection?.items) ? collection.items : [];
    const total = Math.min(Number(collection?.metadata?.total_hits) || items.length, DEEPEST);
    const facts = { total, pages: Math.ceil(total / PER_PAGE) };
    return finish(items.map(toItem).filter(Boolean), query, facts);
  },

  async pick(id, ctx) {
    if (!/^[\w .~()-]{1,160}$/.test(id)) throw new StockError(400, 'That is not a NASA id.');
    const params = new URLSearchParams({ nasa_id: id, media_type: 'image' });
    const { collection } = (await askJson(ctx, nasa, `${API}?${params}`)) || {};
    const entry = (collection?.items || []).find((one) => one?.data?.[0]?.nasa_id === id);
    const item = normalizeItem(toItem(entry));
    if (!item) throw new StockError(404, 'NASA has no such picture.');
    // Widest first among those up to 3840; failing that the smallest that is wider.
    const usable = renditions(entry)
      .filter((link) => PICTURE.test(link.href.split('?')[0]))
      .map((link) => ({
        url: link.href,
        width: Number(link.width) || 0,
        bytes: Number(link.size) || 0,
      }));
    const within = usable.filter((file) => file.width <= WIDEST).sort((a, b) => b.width - a.width);
    const beyond = usable.filter((file) => file.width > WIDEST).sort((a, b) => a.width - b.width);
    const best = within[0]?.width >= WIDEST / 2 ? [...within, ...beyond] : [...beyond, ...within];
    if (!best.length) throw new StockError(502, 'NASA gave no picture file for this id.');
    return { item, files: best };
  },
};

export default nasa;
