/**
 * Fixtures for tests of the generated clips' interface: a stand-in for the
 * generator that answers when the test says so, and — from
 * `./testServer.js` — what a server answers about what is connected. Not
 * part of the runtime API — import it from tests.
 * @module utils/generateUi/testkit
 */

import { cardFor, madeFor } from '#utils/generate/testkit.js';
import { NO_NARRATION } from './connected.js';

export { NO_COMFY, VOICES, presetRow, serverRoutes, statusAnswer } from './testServer.js';
export { NO_NARRATION, cardFor, madeFor };

/** @typedef {import('./needs.js').Need} Need */

/**
 * @typedef {Object} FakeCall - One request the lifecycle made
 * @property {Need} need
 * @property {AbortSignal} signal
 * @property {(patch: Record<string, any>) => void} progress - Report progress
 * @property {(over?: Record<string, any>) => void} finish - The job completes
 * @property {(message: string) => void} fail - The job fails
 */

/**
 * A generator that takes requests and answers when told to. A request
 * whose signal fires is rejected with `Cancelled`, as the job client does.
 * @returns {{ calls: FakeCall[], cards: Need[], open: () => FakeCall[],
 *   make: import('./flight.js').LifecycleDeps['make'],
 *   card: import('./flight.js').LifecycleDeps['card'] }} `open()`: the
 *   requests not answered yet; `cards`: the stand-ins asked for
 */
export function fakeGenerator() {
  /** @type {FakeCall[]} */
  const calls = [];
  /** @type {Need[]} */
  const cards = [];
  /** @type {Set<FakeCall>} */
  const pending = new Set();
  return {
    calls,
    cards,
    open: () => [...pending],
    card: async (need) => {
      cards.push(need);
      return cardFor(need.generate, { clipId: need.clipId });
    },
    make: (need, { signal, onProgress }) =>
      new Promise((resolve, reject) => {
        /** @param {() => void} how */
        const settle = (how) => {
          pending.delete(call);
          how();
        };
        /** @type {FakeCall} */
        const call = {
          need,
          signal,
          progress: (patch) => onProgress(patch),
          finish: (over) =>
            settle(() => resolve(madeFor(need.generate, { clipId: need.clipId, ...over }))),
          fail: (message) => settle(() => reject(new Error(message))),
        };
        calls.push(call);
        pending.add(call);
        signal.addEventListener('abort', () => settle(() => reject(new Error('Cancelled'))));
      }),
  };
}
