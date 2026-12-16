/**
 * Stand-ins for tests of the stock code: nothing here opens a connection.
 * `fixture()` reads a recorded answer; `standIn()` is a way out whose
 * transport answers from a table, with name resolution that never asks a
 * name server — so the guard is exercised for real and the network not at
 * all.
 *
 * The fixtures (`providers/fixtures/`):
 * - `openverse-search.json`, `openverse-item.json`, `openverse-404.json` —
 *   recorded from api.openverse.org on 2026-11-28 (a search for "forest"
 *   with no-derivatives licences let in, one picture, an id that does not
 *   exist), cut to five results and two tags each.
 * - `wikimedia-search.json` — recorded from commons.wikimedia.org the same
 *   day, cut to six pages. `wikimedia-429.txt` is what Wikimedia answered
 *   the request after it: it limited this address. `wikimedia-item.json`
 *   is therefore **not recorded**: it is one page of the search answer in
 *   the shape a `pageids` query answers.
 * - `nasa-search.json`, `nasa-item.json` — recorded from images-api.nasa.gov
 *   the same day, cut to six items, descriptions shortened.
 * - `pexels-*.json` — the examples of the Pexels documentation, not recorded.
 * - `unsplash-*.json` — the search example of the Unsplash documentation
 *   and a photo written to the documented shape, not recorded.
 * @module api/stock/testkit
 */

import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createOutbound } from './outbound.js';

/** A public address every test name resolves to (TEST-NET would be refused). */
export const PUBLIC = '93.184.216.34';

/**
 * @param {string} name - `openverse-search.json`
 * @returns {any} Parsed JSON, or the text of a `.txt`
 */
export function fixture(name) {
  const text = readFileSync(new URL(`./providers/fixtures/${name}`, import.meta.url), 'utf8');
  return name.endsWith('.json') ? JSON.parse(text) : text;
}

/**
 * @typedef {{ status?: number, headers?: Record<string, string>, body?: any }} Reply - `body`:
 *   a Buffer, text, or anything else as JSON
 * @typedef {{ url: string, headers: Record<string, string>, addresses: string[] }} Call
 */

/**
 * A way out that answers from a table.
 * @param {(url: URL, call: Call) => Reply | undefined | Promise<Reply | undefined>} answer -
 *   What each address answers; nothing = 404
 * @param {{ addresses?: Record<string, string>, proxied?: boolean, userAgent?: string }} [options] -
 *   `addresses`: what names resolve to (default: every name to `PUBLIC`; '' = not found)
 * @returns {import('./outbound.js').Outbound & { calls: Call[] }}
 */
export function standIn(answer, options = {}) {
  /** @type {Call[]} */
  const calls = [];
  const lookup = async (/** @type {string} */ host) => {
    const address = options.addresses?.[host] ?? PUBLIC;
    if (!address)
      throw Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND' });
    return [{ address }];
  };
  /** @type {import('./transport.js').Transport} */
  const transport = async (url, { headers = {}, addresses = [] } = {}) => {
    const call = { url: url.href, headers, addresses };
    calls.push(call);
    const reply = (await answer(url, call)) || { status: 404, body: 'not found' };
    const { body = '' } = reply;
    const json = !Buffer.isBuffer(body) && typeof body !== 'string';
    const bytes = Buffer.isBuffer(body) ? body : Buffer.from(json ? JSON.stringify(body) : body);
    const type = json ? { 'content-type': 'application/json' } : {};
    return {
      status: reply.status || 200,
      headers: { ...type, 'content-length': String(bytes.length), ...reply.headers },
      body: /** @type {any} */ (Readable.from([bytes])),
    };
  };
  const way = createOutbound({
    ...{ lookup, userAgent: options.userAgent },
    transport: Object.assign(transport, { proxied: () => options.proxied === true }),
  });
  return Object.assign(way, { calls });
}

/**

/**
 * A server with only the stock routes, a data folder of its own and one
 * registered project — everything a route test needs, and its removal.
 * @param {import('./outbound.js').Outbound} outbound - `standIn(...)`
 * @param {Partial<import('./providers/common.js').Ctx['config']>} [keys]
 * @returns {Promise<{ url: string, folder: string, projectId: string, close: () => Promise<void> }>}
 */
export async function stockServer(outbound, keys = {}) {
  const { mkdtempSync, mkdirSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { default: express } = await import('express');
  const { createProject } = await import('../projects/create.js');
  const { createStockRouter } = await import('../stock.js');
  const root = mkdtempSync(join(tmpdir(), 'nearedit-stock-'));
  const folder = join(root, 'project');
  mkdirSync(folder);
  const before = { ...process.env };
  Object.assign(process.env, { NEAREDIT_DATA_DIR: join(root, 'data'), BROWSE_ROOTS: root });
  const { id: projectId } = /** @type {any} */ (createProject({ path: folder, name: 'Stock' }));
  const config = () => ({ unsplashKey: '', unsplashApp: 'nearedit', pexelsKey: '', ...keys });
  const app = express().use(express.json()).use('/api', createStockRouter({ outbound, config }));
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const close = async () => {
    await new Promise((resolve) => server.close(() => resolve(undefined)));
    for (const name of ['NEAREDIT_DATA_DIR', 'BROWSE_ROOTS']) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
    rmSync(root, { recursive: true, force: true });
  };
  return { url: `http://127.0.0.1:${server.address().port}/api`, folder, projectId, close };
}

/**
 * A real picture, made with ffmpeg.
 * @param {string} size - `64x48`
 * @param {'jpg'|'png'} [kind]
 * @returns {Promise<Buffer>}
 */
export async function makePicture(size, kind = 'jpg') {
  const { run } = await import('../lib/ffmpeg.js');
  const codec =
    kind === 'jpg' ? ['-c:v', 'mjpeg', '-f', 'image2pipe'] : ['-c:v', 'png', '-f', 'image2pipe'];
  const source = ['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=1:d=1`, '-frames:v', '1'];
  const { stdout } = await run('ffmpeg', ['-v', 'error', ...source, ...codec, '-'], {
    binary: true,
  });
  return stdout;
}
