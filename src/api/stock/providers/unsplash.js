/**
 * Unsplash — with the user's own access key (`UNSPLASH_ACCESS_KEY`), to the
 * published API (https://unsplash.com/documentation, API guidelines and
 * API terms, read 2026-11): `Authorization: Client-ID <key>` and
 * `Accept-Version: v1` on api.unsplash.com. What its rules ask of an
 * application, and how each is met:
 * - **Keys stay confidential**: the key is read from the server's
 *   environment and sent to api.unsplash.com only — never to the browser,
 *   never along a redirect to another host.
 * - **Hotlinking**: results show `urls.small` straight from Unsplash, as it
 *   came (with its `ixid`).
 * - **A download is reported**: once a picture was copied into a project,
 *   `links.download_location` is asked, with the key (`used`).
 * - **Attribution**: the photographer and Unsplash are credited, each with
 *   a link that carries `utm_source=<app>&utm_medium=referral`
 *   (`UNSPLASH_APP_NAME`, `nearedit` unless set).
 * - 50 requests an hour for a new key (1000 once Unsplash approved the
 *   application); picture files do not count.
 * Built to the documentation and checked against stand-ins only: there was
 * no key to try it with (docs/app-spec/STOCK-SETUP.md).
 * @module api/stock/providers/unsplash
 */

import { normalizeItem } from '#utils/stock/index.js';
import { StockError } from '../errors.js';
import { PER_PAGE, WIDEST, askJson, finish } from './common.js';

const API = 'https://api.unsplash.com';
const SHAPES = { wide: 'landscape', tall: 'portrait', square: 'squarish' };

/** @param {import('./common.js').Ctx} ctx @returns {Record<string, string>} */
const auth = (ctx) => ({
  Authorization: `Client-ID ${ctx.config.unsplashKey}`,
  'Accept-Version': 'v1',
});

/**
 * A link back to Unsplash, with the referral its terms ask for.
 * @param {unknown} url
 * @param {string} app
 * @returns {string}
 */
function referred(url, app) {
  if (typeof url !== 'string' || !URL.canParse(url)) return '';
  const link = new URL(url);
  link.searchParams.set('utm_source', app);
  link.searchParams.set('utm_medium', 'referral');
  return link.href;
}

/** @param {any} photo @param {string} app @returns {Record<string, any>} */
const toItem = (photo, app) => ({
  ...{ provider: 'unsplash', id: photo?.id },
  ...{ title: photo?.description || photo?.alt_description, creator: photo?.user?.name },
  ...{ creatorUrl: referred(photo?.user?.links?.html, app) },
  ...{ pageUrl: referred(photo?.links?.html, app), thumbUrl: photo?.urls?.small },
  ...{ width: photo?.width, height: photo?.height, license: 'unsplash' },
  licenseUrl: 'https://unsplash.com/license',
});

/** @type {import('./common.js').Provider} */
const unsplash = {
  ...{ id: 'unsplash', name: 'Unsplash', needsKey: true, kinds: ['image'] },
  home: 'https://unsplash.com/',
  note: 'Photos from Unsplash. Credit the photographer and Unsplash; each picture you fetch is reported to Unsplash as a download, as its API terms ask.',
  hosts: ['api.unsplash.com'],
  limit: 'A new Unsplash key allows 50 requests an hour.',
  missing: (config) =>
    config.unsplashKey
      ? ''
      : "Set UNSPLASH_ACCESS_KEY to your own Unsplash access key in the server's environment (docs/app-spec/STOCK-SETUP.md).",

  async search(query, ctx) {
    const params = new URLSearchParams({
      ...{ query: query.q, page: String(query.page), per_page: String(PER_PAGE) },
      ...(query.orientation && { orientation: SHAPES[query.orientation] }),
    });
    const data = await askJson(ctx, unsplash, `${API}/search/photos?${params}`, auth(ctx));
    const photos = Array.isArray(data?.results) ? data.results : [];
    const facts = { total: data?.total, pages: data?.total_pages, shaped: true };
    return finish(
      photos.map((photo) => toItem(photo, ctx.config.unsplashApp)),
      query,
      facts,
    );
  },

  async pick(id, ctx) {
    if (!/^[\w-]{1,40}$/.test(id)) throw new StockError(400, 'That is not an Unsplash photo id.');
    const photo = await askJson(ctx, unsplash, `${API}/photos/${id}`, auth(ctx));
    const item = normalizeItem(toItem(photo, ctx.config.unsplashApp));
    const raw = photo?.urls?.raw;
    if (!item || !(raw || photo?.urls?.full))
      throw new StockError(502, 'Unsplash gave no file for this photo.');
    // The raw address takes a width; whatever it already carries (its ixid) stays.
    const files = [];
    if (typeof raw === 'string' && URL.canParse(raw)) {
      const sized = new URL(raw);
      for (const [name, value] of [
        ['w', String(WIDEST)],
        ['fit', 'max'],
        ['fm', 'jpg'],
        ['q', '85'],
      ])
        sized.searchParams.set(name, value);
      files.push({ url: sized.href, width: Math.min(WIDEST, Number(photo.width) || WIDEST) });
    }
    if (photo.urls.full) files.push({ url: photo.urls.full, width: Number(photo.width) || 0 });
    const told = photo?.links?.download_location;
    return { item, files, ...(told && { used: { url: told, headers: auth(ctx) } }) };
  },
};

export default unsplash;
