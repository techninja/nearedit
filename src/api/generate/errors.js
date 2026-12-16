/**
 * How a generation ends when it does not end well: cancelled — which is
 * nobody's fault and says nothing — or failed, with a sentence for the
 * person who asked.
 * @module api/generate/errors
 */

import { HttpError } from '../lib/httpErrors.js';

/**
 * @returns {Error & { killedBy: string }} What a cancelled run rejects with
 */
export function aborted() {
  return Object.assign(new Error('Generation cancelled'), { killedBy: 'aborted' });
}

/**
 * @param {any} err
 * @returns {boolean} True for the rejection of a cancelled run
 */
export const isAborted = (err) => err?.killedBy === 'aborted';

/**
 * A promise that also ends when a signal fires.
 * @template T
 * @param {Promise<T>} promise
 * @param {AbortSignal} [signal]
 * @returns {Promise<T>} Rejects with `aborted()` when the signal fires first
 */
export function untilAborted(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(aborted());
  return new Promise((resolve, reject) => {
    const stop = () => reject(aborted());
    signal.addEventListener('abort', stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/**
 * A generator that cannot be reached, or answered something unusable.
 * @param {string} name - "ComfyUI"
 * @param {string} url
 * @param {any} err
 * @returns {HttpError} 503 when nothing answers, 502 otherwise
 */
export function unreachable(name, url, err) {
  const cause = err?.cause?.code || err?.cause?.message || err?.code || err?.message || String(err);
  const late = err?.name === 'TimeoutError';
  const refused = late || /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|fetch failed/.test(cause);
  const why = late ? 'no answer in time' : cause;
  return new HttpError(refused ? 503 : 502, `${name} does not answer at ${url} (${why})`);
}
