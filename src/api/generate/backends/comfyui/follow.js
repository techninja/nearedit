/**
 * Following a queued workflow to its end over ComfyUI's WebSocket: which
 * node runs, how far a sampler is, and how it ended. The socket is not
 * trusted to stay: when it is silent for long, or drops, ComfyUI is asked
 * directly what became of the job — a dropped connection costs a progress
 * bar, not a generation. Messages are ComfyUI's own (`execution_cached`,
 * `executing`, `progress`, `execution_error`, `execution_interrupted`).
 * @module api/generate/backends/comfyui/follow
 */

import WebSocket from 'ws';
import { HttpError } from '../../../lib/httpErrors.js';
import { aborted, isAborted, unreachable } from '../../errors.js';
import { executionMessage } from './errors.js';

/** How patient the watch is, milliseconds and counts. */
export const WATCH = Object.freeze({
  ...{ openMs: 10_000, silentMs: 15_000, pollMs: 2000, lost: 5, gone: 2 },
});

/**
 * @typedef {Object} FollowOptions
 * @property {Record<string, number>} weights - How much of the work each
 *   node of the workflow is: a sampler far more than a loader
 * @property {(node: string) => string} classOf - A node's class, for messages
 * @property {(fraction: number, message?: string) => void} onProgress
 * @property {AbortSignal} signal
 */

/**
 * Open the socket a client's jobs are reported over. Messages are kept
 * until somebody follows a prompt, so none is lost between queueing a
 * workflow and learning its id.
 * @param {ReturnType<import('./client.js').comfyClient>} client
 * @param {string} clientId
 * @param {AbortSignal} signal
 * @param {Partial<typeof WATCH>} [patience] - For tests
 * @returns {Promise<{ follow: (promptId: string, options: FollowOptions) => Promise<void>,
 *   close: () => void }>}
 */
export function openWatch(client, clientId, signal, patience = {}) {
  const timing = { ...WATCH, ...patience };
  const socket = new WebSocket(client.socketUrl(clientId), { handshakeTimeout: timing.openMs });
  /** @type {any[]} */
  const kept = [];
  /** @type {((message: any) => void)|null} */
  let hear = null;
  /** @type {(() => void)|null} */
  let dropped = null;
  let closed = false;
  socket.on('message', (data, binary) => {
    if (binary) return; // a preview picture
    let message;
    try {
      message = JSON.parse(String(data));
    } catch {
      return; // not ours to understand: nothing to follow in it
    }
    if (hear) hear(message);
    else kept.push(message);
  });
  socket.on('close', () => {
    closed = true;
    dropped?.();
  });

  /** @type {(promptId: string, options: FollowOptions) => Promise<void>} */
  const follow = (promptId, { weights, classOf, onProgress, signal: stop }) =>
    new Promise((resolve, reject) => {
      const finished = new Set();
      let [current, within, heard, misses, gone, busy] = ['', 0, Date.now(), 0, 0, false];
      const sum = (/** @type {Iterable<string>} */ nodes) =>
        [...nodes].reduce((total, node) => total + (weights[node] || 0), 0);
      const whole = Math.max(1, sum(Object.keys(weights)));
      const say = (/** @type {string} */ message) => {
        const part = sum(finished) + within * (weights[current] || 0);
        onProgress(Math.min(0.99, part / whole), message);
      };
      const end = (/** @type {any} */ err) => {
        clearInterval(timer);
        stop.removeEventListener('abort', cancel);
        hear = dropped = null;
        if (err) reject(err);
        else resolve();
      };
      const cancel = () => end(aborted());
      hear = ({ type, data }) => {
        if (!data || data.prompt_id !== promptId) return;
        heard = Date.now();
        if (type === 'execution_cached') for (const node of data.nodes || []) finished.add(node);
        if (type === 'executing') {
          if (current) finished.add(current);
          if (data.node === null) return end(null);
          [current, within] = [String(data.node), 0];
          say(`Running ${classOf(current)}`);
        }
        if (type === 'progress' && data.max > 0) {
          within = Math.min(1, data.value / data.max);
          say(`${classOf(String(data.node ?? current))}: ${data.value} of ${data.max}`);
        }
        if (type === 'execution_error') end(new HttpError(502, executionMessage(data)));
        if (type === 'execution_interrupted')
          end(new HttpError(502, 'The run was interrupted in ComfyUI itself'));
      };
      dropped = () => say('Lost the connection to ComfyUI — waiting for the result');
      // When nothing is heard, ask: the job may have ended, or ComfyUI may be gone.
      const check = async () => {
        if (busy || (!closed && Date.now() - heard < timing.silentMs)) return;
        busy = true;
        try {
          if (await client.history(promptId, stop)) return end(null);
          gone = (await client.where(promptId, stop)) ? 0 : gone + 1;
          misses = 0;
          if (gone >= timing.gone)
            end(new HttpError(502, 'ComfyUI no longer has this job — was it restarted?'));
        } catch (err) {
          if (isAborted(err) || stop.aborted) return;
          if (++misses >= timing.lost)
            end(new HttpError(503, 'ComfyUI went away during the generation'));
        } finally {
          busy = false;
        }
      };
      const timer = setInterval(check, timing.pollMs);
      stop.addEventListener('abort', cancel, { once: true });
      if (stop.aborted) return cancel();
      if (closed) dropped();
      for (const message of kept.splice(0)) hear?.(message);
    });

  return new Promise((resolve, reject) => {
    const cancel = () => {
      socket.terminate();
      reject(aborted());
    };
    signal.addEventListener('abort', cancel, { once: true });
    const settled = () => signal.removeEventListener('abort', cancel);
    socket.once('open', () => {
      settled();
      resolve({ follow, close: () => socket.terminate() });
    });
    socket.once('error', (err) => {
      settled();
      // After it is open, an error shows as a close: the watch then asks instead.
      if (!closed && socket.readyState !== WebSocket.OPEN)
        reject(unreachable('ComfyUI', client.base, err));
    });
    if (signal.aborted) cancel();
  });
}
