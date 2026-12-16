/**
 * Test helpers for the interface of found pictures: a stand-in for
 * `fetch` that answers the stock routes from a table, found items and
 * providers as the server describes them. Not part of the runtime —
 * import it from tests.
 * @module utils/stockUi/testkit
 */

/** The providers as `GET /stock/providers` lists them on a server without keys. */
export const PROVIDERS = [
  {
    ...{ id: 'openverse', name: 'Openverse', available: true, reason: '', needsKey: false },
    ...{ kinds: ['image'], home: 'https://openverse.org/' },
    note: 'Search made using Openverse; NearEdit is not endorsed or certified by Openverse.',
  },
  {
    ...{ id: 'nasa', name: 'NASA', available: true, reason: '', needsKey: false },
    ...{ kinds: ['image'], home: 'https://images.nasa.gov/', note: 'Name NASA as the source.' },
  },
  {
    ...{ id: 'unsplash', name: 'Unsplash', available: false, needsKey: true, kinds: ['image'] },
    reason: 'Set UNSPLASH_ACCESS_KEY to an access key of your own Unsplash application.',
    ...{ home: 'https://unsplash.com/', note: 'Photos from Unsplash.' },
  },
];

/**
 * A found item.
 * @param {string} id
 * @param {Record<string, any>} [extra]
 * @returns {import('#utils/stock/item.js').FoundItem}
 */
export function foundItem(id, extra = {}) {
  return {
    ...{ provider: 'openverse', id, title: `Picture ${id}`, creator: 'A. Person' },
    ...{ creatorUrl: 'https://example.org/a', pageUrl: `https://example.org/p/${id}` },
    ...{ thumbUrl: `https://example.org/t/${id}.jpg`, width: 4000, height: 2667 },
    ...{ license: 'cc-by-4.0', licenseUrl: '' },
    ...extra,
  };
}

/**
 * What `POST /stock/fetch` answers for an item: the file in the project.
 * @param {import('#utils/stock/item.js').FoundItem} item
 * @returns {Record<string, any>}
 */
export function fetched(item) {
  const { provider, id, title, creator, creatorUrl, pageUrl, license, width, height } = item;
  const source = { provider, id, title, creator, creatorUrl, pageUrl, license };
  const filename = `${provider}-${id}.jpg`;
  const filePath = `/project/stock/${filename}`;
  const media = { filename, filePath, type: 'image', width, height, duration: null, source };
  return { file: filePath, source, cached: false, warnings: [], media };
}

/**
 * Replace `fetch` until `restore()` is called.
 * @param {Record<string, any>} routes - Keyed by `"METHOD /api/path"`: the
 *   JSON to answer with, `[status, json]`, or a function of `{ query, body }`
 *   that gives either (it may be async)
 * @returns {{ calls: { method: string, path: string, query: Record<string, string>,
 *   body: any }[], restore: () => void }}
 */
export function fakeFetch(routes) {
  const real = globalThis.fetch;
  /** @type {{ method: string, path: string, query: Record<string, string>, body: any }[]} */
  const calls = [];
  globalThis.fetch = /** @type {any} */ (
    async (/** @type {string} */ input, /** @type {RequestInit} */ init = {}) => {
      const url = new URL(input, 'http://localhost');
      const method = (init.method || 'GET').toUpperCase();
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      const query = Object.fromEntries(url.searchParams);
      calls.push({ method, path: url.pathname, query, body });
      const route = routes[`${method} ${url.pathname}`];
      const answer = typeof route === 'function' ? await route({ query, body }) : route;
      const [status, data] =
        route === undefined
          ? [404, { error: 'Not found' }]
          : Array.isArray(answer)
            ? answer
            : [200, answer];
      return new Response(JSON.stringify(data), { status });
    }
  );
  return {
    calls,
    restore() {
      globalThis.fetch = real;
    },
  };
}
