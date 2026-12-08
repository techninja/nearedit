/**
 * The HTTP routes of the stand-in ComfyUI, each answering in the shape of
 * the real one (ComfyUI's `server.py`). Not a test file itself.
 * @module tests/generate/comfyStubRoutes
 */

import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { objectInfo } from './comfyStubNodes.js';
import { validatePrompt } from './comfyStubValidate.js';

const STATS = {
  system: { os: 'posix', comfyui_version: '0.0.0-standin', python_version: 'none' },
  devices: [
    { name: 'stand-in (no graphics card)', type: 'cpu', index: 0, vram_total: 0, vram_free: 0 },
  ],
};

/** @param {import('node:http').IncomingMessage} req @returns {Promise<Buffer>} */
async function bodyOf(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/**
 * @param {any} stub - What the server remembers: `prompts`, `uploads`, `stops`, `pending`
 * @param {{ dir: string, pump: () => void, running: () => string,
 *   interrupt: (id: string) => void }} server
 * @returns {Record<string, (req: any, res: any, url: URL) => Promise<any>|any>}
 *   By `METHOD /path`; each returns the JSON to answer (`status` sets the
 *   code), or nothing when it answered itself
 */
export function stubRoutes(stub, { dir, pump, running, interrupt }) {
  return {
    'GET /system_stats': () => STATS,
    // Not ComfyUI's: what this stand-in was asked, for whoever tries it out by hand.
    'GET /stub': () => ({
      ...{ prompts: stub.prompts.length, uploads: [...stub.uploads], stops: stub.stops },
      ...{ running: running(), pending: stub.pending.length },
    }),
    'GET /object_info': () => objectInfo(),
    'GET /queue': () => ({
      queue_running: running() ? [[0, running(), {}, {}, []]] : [],
      queue_pending: stub.pending.map((/** @type {any} */ item) => [0, item.id, {}, {}, []]),
    }),
    async 'POST /prompt'(req) {
      const { prompt, client_id: sid } = JSON.parse(String(await bodyOf(req)));
      stub.prompts.push(prompt);
      const refused = validatePrompt(prompt, stub.uploads);
      if (refused) return { status: 400, ...refused };
      const id = randomUUID();
      stub.pending.push({ id, prompt, sid });
      setImmediate(pump);
      return { prompt_id: id, number: stub.prompts.length, node_errors: {} };
    },
    async 'POST /queue'(req) {
      const { delete: gone = [], clear } = JSON.parse(String(await bodyOf(req)));
      const kept = (/** @type {any} */ item) => !clear && !gone.includes(item.id);
      stub.pending = stub.pending.filter(kept);
      return {};
    },
    async 'POST /interrupt'(req) {
      const { prompt_id: id } = JSON.parse(String(await bodyOf(req)) || '{}');
      stub.stops.push(id || '');
      interrupt(id || '');
      return {};
    },
    async 'POST /upload/image'(req) {
      const name = /filename="([^"]+)"/.exec((await bodyOf(req)).toString('latin1'))?.[1];
      if (!name) return { status: 400 };
      stub.uploads.add(name);
      return { name, subfolder: '', type: 'input' };
    },
    'GET /view'(_req, res, url) {
      const name = url.searchParams.get('filename') || '';
      const file = join(dir, url.searchParams.get('subfolder') || '', name);
      if (!name || name.includes('..') || name.startsWith('/')) return { status: 400 };
      if (!existsSync(file)) return { status: 404 };
      createReadStream(file).pipe(res);
    },
  };
}
