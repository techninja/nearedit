/**
 * One request for the take of one description, from asking to attaching:
 * can anything connected make it, make it (following the job's progress),
 * put the result into the document, and make sure the document took it.
 * Everything it touches is handed in (`LifecycleDeps`).
 * @module utils/generateUi/flight
 */

import { flightKey } from './needs.js';

/** @typedef {import('./state.js').ClipJob} ClipJob */
/** @typedef {import('./needs.js').Need} Need */

/**
 * What the life of a generated clip needs of its surroundings.
 * @typedef {Object} LifecycleDeps
 * @property {() => Need[]} needs - What the document needs now: `generateNeeds(getDoc())`
 * @property {() => boolean} busy - A drag is under way
 * @property {(need: Need, opts: { signal: AbortSignal,
 *   onProgress: (patch: Partial<ClipJob>) => void }) => Promise<any>} make - Ask
 *   the server and follow the job; resolves to its result, rejects — with
 *   the reason as its message — when it fails or `signal` fires
 * @property {(need: Need) => Promise<any>} card - The stand-in card of a description
 * @property {(made: any) => Promise<unknown>|void} attach - Put a result into the document
 * @property {(need: Need, made: any) => void} [restore] - Put a result made
 *   earlier back on a clip that no longer holds it (an undo went past it)
 * @property {(need: Need) => Promise<{ available: boolean, reason: string }>} available - Can
 *   anything connected make this?
 * @property {(clipId: string, job: ClipJob|null) => void} note - Publish where a clip stands
 * @property {(ended: { need: Need, made?: any, error?: string }) => void} [announce] - A
 *   take was made or failed
 * @property {number} [delay] - Quiet time before the document is looked at, ms
 */

/**
 * @typedef {Object} Flight
 * @property {string} key - `flightKey` of what it asks for
 * @property {Need} need - The request: the first clip's
 * @property {Set<string>} clipIds - The clips it speaks for
 * @property {AbortController} controller
 * @property {ClipJob} job - What is said about it
 * @property {boolean} dropped - Nobody waits for it any more: it says nothing further
 * @property {any} made - Its result, once there is one
 */

/** A result that the document did not take. */
export const NOT_ATTACHED = 'A take was made, but the clip did not take it';

/** @type {ClipJob} */
export const STARTING = Object.freeze({
  ...{ status: 'starting', progress: 0, message: '', jobId: '', ahead: 0 },
});

/**
 * Run one request to its end.
 * @param {LifecycleDeps} deps
 * @param {Flight} flight
 * @param {{ say: (patch: Partial<ClipJob>) => void, stopped: () => boolean }} watch -
 *   `say` publishes the state of the flight's clips
 * @returns {Promise<boolean>} True when the clips keep what was last said
 *   about them — it failed, was cancelled, cannot be made here or was not
 *   taken; false when there is nothing more to say
 */
export async function runFlight(deps, flight, { say, stopped }) {
  const { need, controller } = flight;
  const { signal } = controller;
  say({});
  try {
    const status = await deps.available(need);
    if (signal.aborted) throw new Error('Cancelled');
    if (!status.available) {
      say({ status: 'unavailable', message: status.reason });
      return true;
    }
    const made = await deps.make(need, { signal, onProgress: say });
    flight.made = made;
    if (stopped()) return false;
    // Also when nobody waits any more: the file is real, and the work is kept.
    await deps.attach(made);
    if (flight.dropped) return false;
    const still = deps.needs().find((other) => other.clipId === need.clipId);
    if (still && flightKey(still) === flight.key) {
      say({ status: 'error', message: NOT_ATTACHED });
      return true;
    }
    deps.announce?.({ need, made });
    return false;
  } catch (err) {
    if (flight.dropped || stopped()) return false;
    const cancelled = signal.aborted;
    const error = cancelled ? '' : String(/** @type {any} */ (err)?.message || err);
    say({ status: cancelled ? 'cancelled' : 'error', message: error, progress: 0 });
    if (!cancelled) deps.announce?.({ need, error });
    return true;
  }
}
