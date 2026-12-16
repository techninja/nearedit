/**
 * Stock routes — found pictures: which providers there are, a search, and
 * copying a picked picture into a project with where it came from. Thin:
 * the providers are in stock/providers/, the way out in stock/outbound.js,
 * the copying in stock/pick.js. Keys never leave the server.
 * Contract: docs/app-spec/STOCK.md § Server.
 * @module api/stock
 */

import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { Router } from 'express';
import { createLimiter } from './lib/concurrency.js';
import { getConfig } from './lib/config.js';
import { cachedProbe } from './lib/probeCache.js';
import { getProjectDir } from './lib/registry.js';
import { StockError } from './stock/errors.js';
import { createOutbound } from './stock/outbound.js';
import { pickPicture } from './stock/pick.js';
import { PROVIDERS, describeProviders, providerById } from './stock/providers/index.js';
import { parseSearch, searchProvider } from './stock/search.js';

/**
 * Answer a failed request: expected problems keep their status and their
 * plain words; anything else is a 500 that says so, without a stack.
 * @param {import('express').Response} res
 * @param {any} err
 */
function fail(res, err) {
  if (err instanceof StockError) {
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    return res.status(err.status).json(err.toJSON());
  }
  console.error('[stock]', err);
  res.status(500).json({ error: 'Looking for pictures failed', detail: err.message });
}

/**
 * The stock routes.
 * @param {{ outbound?: import('./stock/outbound.js').Outbound,
 *   config?: () => import('./stock/providers/common.js').Ctx['config'] }} [options] -
 *   Stand-ins for tests: the way out, and the keys
 * @returns {import('express').Router}
 */
export function createStockRouter(options = {}) {
  const router = Router();
  /** @type {import('./stock/outbound.js').Outbound|undefined} */
  let way = options.outbound;
  const context = () => {
    const { stock } = getConfig();
    way ||= createOutbound(stock);
    return { outbound: way, config: options.config ? options.config() : stock };
  };
  // Providers ask for requests one after the other: two at a time at most, each.
  const lanes = new Map(PROVIDERS.map((provider) => [provider.id, createLimiter(2)]));

  /**
   * @param {unknown} id
   * @param {import('./stock/providers/common.js').Ctx} ctx
   * @returns {import('./stock/providers/common.js').Provider}
   */
  const usable = (id, ctx) => {
    const provider = providerById(id);
    const known = PROVIDERS.map((one) => one.id).join(', ');
    if (!provider)
      throw new StockError(404, `There is no provider "${String(id ?? '')}".`, {
        detail: `One of: ${known}`,
      });
    const reason = provider.missing(ctx.config);
    if (reason) throw new StockError(503, `${provider.name} needs a key.`, { detail: reason });
    return provider;
  };

  /** GET /api/stock/providers — who can be asked, and why not */
  router.get('/stock/providers', (_req, res) => {
    res.json({ providers: describeProviders(context().config) });
  });

  /** GET /api/stock/search?provider=&q=&page=&orientation=&licenses= */
  router.get('/stock/search', async (req, res) => {
    try {
      const ctx = context();
      const provider = usable(req.query.provider, ctx);
      const query = parseSearch(req.query);
      const found = await lanes.get(provider.id)(() => searchProvider(provider, query, ctx));
      res.json({ provider: provider.id, ...found });
    } catch (err) {
      fail(res, err);
    }
  });

  /** POST /api/stock/fetch — { projectId, provider, id } → the picture in the project */
  router.post('/stock/fetch', async (req, res) => {
    try {
      const { projectId, provider: providerId, id } = req.body || {};
      const ctx = context();
      const provider = usable(providerId, ctx);
      if (typeof id !== 'string' || !id.trim() || id.length > 200)
        throw new StockError(400, 'Say which picture: id is missing.');
      const folder = getProjectDir(typeof projectId === 'string' ? projectId : '');
      if (!folder) throw new StockError(404, 'Project not found');
      const request = { provider, id: id.trim(), folder, ctx };
      const picked = await lanes.get(provider.id)(() => pickPicture(request));
      const stat = statSync(picked.file);
      /** @type {{ width?: number, height?: number }} */
      const facts = (await cachedProbe(picked.file, stat)) || {};
      // Enough of a media item to put the picture on the timeline at once (`insertMedia`).
      const media = {
        ...{ filename: basename(picked.file), filePath: picked.file, type: 'image' },
        ...{ size: stat.size, mtime: Math.round(stat.mtimeMs), duration: null },
        ...{ width: facts.width ?? null, height: facts.height ?? null, source: picked.source },
      };
      res.json({ ...picked, media });
    } catch (err) {
      fail(res, err);
    }
  });

  return router;
}

export const stockRouter = createStockRouter();
