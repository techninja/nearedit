/**
 * Openverse — openly licensed pictures gathered from many collections
 * (https://api.openverse.org/v1/, read 2026-11). No key: anonymous use is
 * what its own site runs on, within limits it sends with every answer
 * (`x-ratelimit-*`) and pages of 20. Its terms ask that an application says
 * it was made using Openverse and is not endorsed by it, that nothing is
 * scraped, and that works are attributed; Openverse does not verify the
 * licences it passes on — so the licence and the source page are always
 * shown. Licences are chosen by its own `license` filter.
 * @module api/stock/providers/openverse
 */

import { ccKindsOffered, ccLicenseId, licenseFromUrl, normalizeItem } from '#utils/stock/index.js';
import { StockError } from '../errors.js';
import { PER_PAGE, askJson, finish } from './common.js';

const API = 'https://api.openverse.org/v1/images/';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * @param {any} raw - An image of the API
 * @returns {string} A licence id
 */
function licenseOf(raw) {
  const kind = String(raw.license || '').toLowerCase();
  if (kind === 'cc0') return 'cc0-1.0';
  if (kind === 'pdm') return 'pdm-1.0';
  if (/^by(-nc)?(-sa|-nd)?$/.test(kind)) return ccLicenseId(kind, raw.license_version);
  return licenseFromUrl(raw.license_url) || kind || 'unknown';
}

/** @param {any} raw @returns {Record<string, any>} */
const toItem = (raw) => ({
  ...{ provider: 'openverse', id: raw.id, title: raw.title, creator: raw.creator },
  ...{ creatorUrl: raw.creator_url, pageUrl: raw.foreign_landing_url, thumbUrl: raw.thumbnail },
  ...{ width: raw.width, height: raw.height, license: licenseOf(raw) },
  licenseUrl: raw.license_url,
});

/** @type {import('./common.js').Provider} */
const openverse = {
  ...{ id: 'openverse', name: 'Openverse', needsKey: false, kinds: ['image'] },
  home: 'https://openverse.org/',
  note: 'Search made using Openverse; NearEdit is not endorsed or certified by Openverse. Openverse does not verify the licences it lists: look at the source page before you publish.',
  hosts: ['api.openverse.org'],
  limit: 'Openverse limits how often one address may ask without an account.',
  missing: () => '',

  async search(query, ctx) {
    const params = new URLSearchParams({
      ...{ q: query.q, page: String(query.page), page_size: String(PER_PAGE) },
      license: ['cc0', 'pdm', ...ccKindsOffered(query.offer)].join(','),
      ...(query.orientation && { aspect_ratio: query.orientation }),
    });
    const data = await askJson(ctx, openverse, `${API}?${params}`);
    const results = Array.isArray(data?.results) ? data.results : [];
    const { page, page_count: pages, result_count: total } = data || {};
    return finish(results.map(toItem), query, { page, pages, total, shaped: true });
  },

  async pick(id, ctx) {
    if (!ID.test(id)) throw new StockError(400, 'That is not the id of an Openverse picture.');
    const raw = await askJson(ctx, openverse, `${API}${id.toLowerCase()}/`);
    const item = normalizeItem(toItem(raw));
    if (!item || !raw.url) throw new StockError(502, 'Openverse gave no file for this picture.');
    return { item, files: [{ url: raw.url, width: Number(raw.width) || 0 }] };
  },
};

export default openverse;
