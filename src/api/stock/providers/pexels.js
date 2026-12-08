/**
 * Pexels — with the user's own key (`PEXELS_API_KEY`), to the published API
 * (https://www.pexels.com/api/documentation/, read 2026-11):
 * `Authorization: <key>` on api.pexels.com, `GET /v1/search` and
 * `GET /v1/photos/:id`. Its guidelines, and how each is met:
 * - **A prominent link to Pexels** wherever its results are shown: the
 *   provider's `note` and `home`, for the interface to show.
 * - **Credit the photographer** — "Photo by … on Pexels", linked to the
 *   photo's page: the credit a clip gets and the credits text.
 * - **No copy of Pexels itself**, no wallpaper application: a picture is
 *   fetched only when a person picks it for a timeline.
 * - 200 requests an hour and 20 000 a month by default; the key stays on
 *   the server.
 * Built to the documentation and checked against stand-ins only: there was
 * no key to try it with (docs/app-spec/STOCK-SETUP.md).
 * @module api/stock/providers/pexels
 */

import { normalizeItem } from '#utils/stock/index.js';
import { StockError } from '../errors.js';
import { PER_PAGE, askJson, finish } from './common.js';

const API = 'https://api.pexels.com/v1';
const SHAPES = { wide: 'landscape', tall: 'portrait', square: 'square' };

/** @param {import('./common.js').Ctx} ctx @returns {Record<string, string>} */
const auth = (ctx) => ({ Authorization: ctx.config.pexelsKey });

/** @param {any} photo @returns {Record<string, any>} */
const toItem = (photo) => ({
  ...{ provider: 'pexels', id: String(photo?.id ?? ''), title: photo?.alt },
  ...{ creator: photo?.photographer, creatorUrl: photo?.photographer_url, pageUrl: photo?.url },
  ...{ thumbUrl: photo?.src?.medium, width: photo?.width, height: photo?.height },
  ...{ license: 'pexels', licenseUrl: 'https://www.pexels.com/license/' },
});

/** @type {import('./common.js').Provider} */
const pexels = {
  ...{ id: 'pexels', name: 'Pexels', needsKey: true, kinds: ['image'] },
  home: 'https://www.pexels.com/',
  note: 'Photos provided by Pexels. Credit the photographer where you can.',
  hosts: ['api.pexels.com'],
  limit: 'A Pexels key allows 200 requests an hour and 20 000 a month.',
  missing: (config) =>
    config.pexelsKey
      ? ''
      : "Set PEXELS_API_KEY to your own Pexels key in the server's environment (docs/app-spec/STOCK-SETUP.md).",

  async search(query, ctx) {
    const params = new URLSearchParams({
      ...{ query: query.q, page: String(query.page), per_page: String(PER_PAGE) },
      ...(query.orientation && { orientation: SHAPES[query.orientation] }),
    });
    const data = await askJson(ctx, pexels, `${API}/search?${params}`, auth(ctx));
    const photos = Array.isArray(data?.photos) ? data.photos : [];
    const total = Number(data?.total_results) || photos.length;
    const facts = { page: data?.page, total, pages: Math.ceil(total / PER_PAGE), shaped: true };
    return finish(photos.map(toItem), query, facts);
  },

  async pick(id, ctx) {
    if (!/^\d{1,15}$/.test(id)) throw new StockError(400, 'That is not a Pexels photo id.');
    const photo = await askJson(ctx, pexels, `${API}/photos/${id}`, auth(ctx));
    const item = normalizeItem(toItem(photo));
    const src = photo?.src || {};
    // The original, as it is; the largest ready-made rendition if that cannot be used.
    const files = [
      ...(src.original ? [{ url: src.original, width: Number(photo.width) || 0 }] : []),
      ...(src.large2x ? [{ url: src.large2x, width: 1880 }] : []),
    ];
    if (!item || !files.length) throw new StockError(502, 'Pexels gave no file for this photo.');
    return { item, files };
  },
};

export default pexels;
