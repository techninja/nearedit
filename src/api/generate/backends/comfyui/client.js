/**
 * ComfyUI's own interface, as much of it as a generation needs: queue a
 * workflow, ask what became of it, fetch the file, upload a start picture,
 * stop a run. Routes and shapes follow ComfyUI's server
 * (docs.comfy.org/development/comfyui-server/comms_routes and its
 * `script_examples/`). Every call has a time limit; none is retried here.
 * @module api/generate/backends/comfyui/client
 */

import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpError } from '../../../lib/httpErrors.js';
import { isAborted, unreachable, untilAborted } from '../../errors.js';

/** A question ComfyUI answers from memory gets this long; a file somewhat longer. */
const ANSWER_MS = 15_000;
const FILE_MS = 10 * 60_000;

/**
 * @typedef {Object} ComfyFile - A file ComfyUI made, as its history names it
 * @property {string} filename
 * @property {string} [subfolder]
 * @property {string} [type] - `output`, `temp` or `input`
 */

/** What `POST /prompt` answers when it will not run a workflow. */
export class ComfyRefusal extends Error {
  /** @param {any} body - `{ error, node_errors }` */
  constructor(body) {
    super(body?.error?.message || 'ComfyUI refused the workflow');
    this.body = body;
  }
}

/**
 * @param {string} baseUrl - `http://127.0.0.1:8188`
 * @returns {ReturnType<typeof createClient>}
 */
export function comfyClient(baseUrl) {
  return createClient(baseUrl.replace(/\/+$/, ''));
}

/** @param {string} base */
function createClient(base) {
  /**
   * @param {string} path
   * @param {{ method?: string, body?: any, signal?: AbortSignal, ms?: number, form?: FormData }} [how]
   * @returns {Promise<Response>}
   */
  const ask = async (path, { method = 'GET', body, signal, ms = ANSWER_MS, form } = {}) => {
    const limits = [AbortSignal.timeout(ms), ...(signal ? [signal] : [])];
    const json = body === undefined ? undefined : JSON.stringify(body);
    const headers = json ? { 'Content-Type': 'application/json' } : undefined;
    const options = { method, headers, body: form || json, signal: AbortSignal.any(limits) };
    try {
      return await untilAborted(fetch(`${base}${path}`, options), signal);
    } catch (err) {
      throw isAborted(err) || signal?.aborted ? err : unreachable('ComfyUI', base, err);
    }
  };
  /** @type {(path: string, how?: object) => Promise<any>} */
  const json = async (path, how) => {
    const res = await ask(path, how);
    if (!res.ok) throw new HttpError(502, `ComfyUI answered ${res.status} to ${path}`);
    return res.json().catch(() => {
      throw new HttpError(502, `ComfyUI's answer to ${path} is not JSON`);
    });
  };
  return {
    base,
    socketUrl: (/** @type {string} */ clientId) =>
      `${base.replace(/^http/, 'ws')}/ws?clientId=${encodeURIComponent(clientId)}`,
    stats: (/** @type {AbortSignal} */ signal = undefined) =>
      json('/system_stats', { signal, ms: 5000 }),
    objectInfo: (/** @type {AbortSignal} */ signal = undefined) =>
      json('/object_info', { signal, ms: 60_000 }),
    /**
     * Queue a workflow.
     * @param {object} prompt - The filled workflow
     * @param {string} clientId - The id the socket was opened with
     * @param {AbortSignal} [signal]
     * @returns {Promise<string>} The prompt's id
     * @throws {ComfyRefusal} When ComfyUI will not run it
     */
    async queue(prompt, clientId, signal) {
      const res = await ask('/prompt', {
        method: 'POST',
        body: { prompt, client_id: clientId },
        signal,
      });
      const answer = await res.json().catch(() => null);
      if (!res.ok || typeof answer?.prompt_id !== 'string') {
        if (answer?.error) throw new ComfyRefusal(answer);
        throw new HttpError(502, `ComfyUI answered ${res.status} to the workflow`);
      }
      return answer.prompt_id;
    },
    /** @returns {Promise<any|null>} What became of a prompt; null while it has not ended */
    history: async (/** @type {string} */ id, /** @type {AbortSignal} */ signal) =>
      (await json(`/history/${encodeURIComponent(id)}`, { signal }))?.[id] ?? null,
    /** @returns {Promise<'running'|'pending'|''>} Where a prompt is in the queue */
    async where(/** @type {string} */ id, /** @type {AbortSignal} */ signal = undefined) {
      const queue = await json('/queue', { signal });
      const has = (/** @type {any} */ list) =>
        Array.isArray(list) && list.some((item) => Array.isArray(item) && item[1] === id);
      return has(queue?.queue_running) ? 'running' : has(queue?.queue_pending) ? 'pending' : '';
    },
    /** Take a prompt out of the queue, and stop it when it is the one running. */
    async stop(/** @type {string} */ id) {
      await ask('/queue', { method: 'POST', body: { delete: [id] } });
      // An older ComfyUI interrupts whatever runs: only ask when it is ours.
      if ((await this.where(id)) === 'running')
        await ask('/interrupt', { method: 'POST', body: { prompt_id: id } });
    },
    /**
     * Fetch a file ComfyUI made.
     * @param {ComfyFile} file
     * @param {string} target - Where to write it
     * @param {AbortSignal} [signal]
     */
    async fetchFile({ filename, subfolder = '', type = 'output' }, target, signal) {
      const query = new URLSearchParams({ filename, subfolder, type });
      const res = await ask(`/view?${query}`, { signal, ms: FILE_MS });
      if (!res.ok || !res.body)
        throw new HttpError(502, `ComfyUI does not give out ${filename} (${res.status})`);
      await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), createWriteStream(target));
    },
    /**
     * Upload a picture into ComfyUI's input folder.
     * @param {string} path - The picture
     * @param {string} name - What to call it there
     * @param {AbortSignal} [signal]
     * @returns {Promise<string>} The name an image loader finds it by
     */
    async upload(path, name, signal) {
      const form = new FormData();
      form.append('image', new Blob([await readFile(path)]), name || basename(path));
      form.append('type', 'input');
      form.append('overwrite', 'true');
      const res = await ask('/upload/image', { method: 'POST', form, signal, ms: 120_000 });
      const answer = res.ok ? await res.json().catch(() => null) : null;
      if (typeof answer?.name !== 'string')
        throw new HttpError(502, `ComfyUI did not take the start picture (${res.status})`);
      return answer.subfolder ? `${answer.subfolder}/${answer.name}` : answer.name;
    },
  };
}
