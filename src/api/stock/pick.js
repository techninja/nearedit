/**
 * Picking a found picture: its file is copied into the project —
 * `<project>/stock/<provider>-<id>.<ext>`, written beside under another
 * name and renamed only when it is whole — and where it came from is
 * written into its sidecar. A picture that is there already is found, not
 * fetched again. Nothing half-written is ever left behind.
 * Contract: docs/app-spec/STOCK.md § In the project.
 * @module api/stock/pick
 */

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  cleanSource,
  licenseFacts,
  mayOffer,
  sourceOfItem,
  stockName,
} from '#utils/stock/index.js';
import { readSidecarRaw, updateSidecar } from '../lib/sidecar.js';
import { StockError } from './errors.js';
import { download } from './download.js';
import { PICTURE_EXTS, fitPicture } from './picture.js';
import { WIDEST } from './providers/common.js';

/** Picking never narrows by licence — except that a work that may not be changed is not fetched. */
const ANY = { shareAlike: true, nonCommercial: true };
/** Fetches under way, by target: asked twice at once, a picture is fetched once. */
const underway = new Map();

/**
 * @typedef {Object} PickResult
 * @property {string} file - Absolute path of the picture in the project
 * @property {import('#utils/stock/item.js').Source} source
 * @property {boolean} cached - It was there already: nothing was fetched
 * @property {string[]} warnings - What did not go as it should, in plain words
 */

/**
 * @param {string} dir
 * @param {string} name
 * @returns {{ file: string, source: any } | null} The picture of that name with a source beside it
 */
function alreadyThere(dir, name) {
  for (const ext of PICTURE_EXTS) {
    const file = join(dir, `${name}.${ext}`);
    const source = existsSync(file) ? cleanSource(readSidecarRaw(file)?.source) : null;
    if (source) return { file, source };
  }
  return null;
}

/**
 * @param {{ provider: import('./providers/common.js').Provider, id: string, folder: string,
 *   ctx: import('./providers/common.js').Ctx }} request - `folder`: the project's folder
 * @returns {Promise<PickResult>}
 */
async function fetchPicture({ provider, id, folder, ctx }) {
  const name = stockName(provider.id, id);
  const dir = join(folder, 'stock');
  const picked = await provider.pick(id, ctx);
  const { item } = picked;
  if (!mayOffer(item.license, ANY)) {
    const { name: license, known } = licenseFacts(item.license);
    const why = known
      ? `its licence (${license}) does not allow changing it`
      : 'its licence is not one NearEdit can read';
    throw new StockError(422, `This picture is not fetched: ${why}.`, { detail: item.pageUrl });
  }
  const { bytes, kind } = await download(picked.files, ctx.outbound);
  mkdirSync(dir, { recursive: true });
  const part = join(dir, `.${name}.${randomBytes(4).toString('hex')}.${kind}`);
  const file = join(dir, `${name}.${kind}`);
  try {
    writeFileSync(part, bytes);
    if (!(await fitPicture(part, { widest: WIDEST })))
      throw new StockError(422, 'What the provider sent cannot be read as a picture.');
    renameSync(part, file);
  } finally {
    rmSync(part, { force: true });
  }
  const source = sourceOfItem(item);
  updateSidecar(file, { source });
  /** @type {string[]} */
  const warnings = [];
  if (picked.used) {
    // The provider is told of the download; a picture that is here stays here if that fails.
    const { url, headers } = picked.used;
    const told = await ctx.outbound
      .request(url, { hosts: provider.hosts, headers })
      .catch((err) => err);
    if (told instanceof Error || told.status !== 200)
      warnings.push(
        `${provider.name} could not be told of this download: ${told.message || told.status}`,
      );
  }
  return { file, source, cached: false, warnings };
}

/**
 * Copy a found picture into a project, or find it there.
 * @param {{ provider: import('./providers/common.js').Provider, id: string, folder: string,
 *   ctx: import('./providers/common.js').Ctx }} request
 * @returns {Promise<PickResult>}
 */
export function pickPicture(request) {
  const name = stockName(request.provider.id, request.id);
  if (!name) return Promise.reject(new StockError(400, 'That id cannot name a picture.'));
  const dir = join(request.folder, 'stock');
  const there = alreadyThere(dir, name);
  if (there) return Promise.resolve({ ...there, cached: true, warnings: [] });
  const key = join(dir, name);
  if (!underway.has(key)) {
    const work = fetchPicture(request).finally(() => underway.delete(key));
    underway.set(key, work);
  }
  return underway.get(key);
}
