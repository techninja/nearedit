/**
 * Hearing something before deciding: one small player for the narration
 * takes of a clip and for the samples of voices. One sound at a time — a
 * second one stops the first — and whoever shows a play button watches
 * `listenState` to know whether it is theirs that plays.
 * @module utils/generateUi/listen
 */

import { createObservable } from '#utils/ui/observable.js';

/**
 * @typedef {Object} ListenState
 * @property {string} owner - What plays or is being fetched: `take:<file>`,
 *   `voice:<id>`; '' for nothing
 * @property {boolean} loading - It is still being fetched
 * @property {string} problem - Why the last one could not be played
 * @property {string} failed - Whose problem that is
 */

/** @type {import('#utils/ui/observable.js').Observable<ListenState>} */
export const listenState = createObservable({
  ...{ owner: '', loading: false, problem: '', failed: '' },
});

/** @type {HTMLAudioElement|null} */
let player = null;
/** Counts requests: an answer that is not the latest one's is dropped. */
let serial = 0;

/** Stop what plays. */
export function stopListening() {
  serial += 1;
  player?.pause();
  player = null;
  if (listenState.get().owner) listenState.set({ owner: '', loading: false });
}

/**
 * Play a sound, or stop it when it is the one playing.
 * @param {string} owner - Who it belongs to
 * @param {() => string | Promise<string>} source - Its address, fetched when asked
 * @returns {Promise<void>} Settled once it plays, or could not
 */
export async function listenTo(owner, source) {
  const mine = listenState.get().owner === owner;
  stopListening();
  if (mine) return;
  const asked = ++serial;
  listenState.set({ owner, loading: true, problem: '', failed: '' });
  try {
    const url = await source();
    if (asked !== serial) return;
    const audio = new Audio(url);
    player = audio;
    const ended = () => asked === serial && stopListening();
    audio.addEventListener('ended', ended);
    audio.addEventListener('error', () => {
      if (asked !== serial) return;
      stopListening();
      listenState.set({ problem: 'The sound could not be played', failed: owner });
    });
    await audio.play();
    if (asked === serial) listenState.set({ loading: false });
  } catch (err) {
    if (asked !== serial) return;
    stopListening();
    listenState.set({ problem: String(err?.message || err), failed: owner });
  }
}
