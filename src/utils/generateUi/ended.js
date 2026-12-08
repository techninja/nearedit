/**
 * What stays after a request has ended. Two things: how it ended, when it
 * did not end well — failed, cancelled, impossible here — stays said about
 * its clips until their description changes or somebody asks again; and
 * what it made is remembered while the page is open, so that a clip which
 * lost its take to an undo (the take arrived after the step undo went back
 * to) gets it back without anything being generated twice.
 * @module utils/generateUi/ended
 */

import { flightKey } from './needs.js';

/** @typedef {import('./needs.js').Need} Need */

/**
 * @param {Pick<import('./flight.js').LifecycleDeps, 'note'|'restore'>} deps
 * @returns {{ hold: (clipId: string, key: string) => void,
 *   release: (clipId: string) => void, remember: (key: string, made: any) => void,
 *   forget: (takeKey: string) => void, check: (needs: Need[]) => void }}
 */
export function createEnded(deps) {
  /** @type {Map<string, string>} Clip → the request whose end is still said about it */
  const held = new Map();
  /** @type {Map<string, any>} What was made, by what was asked */
  const known = new Map();
  return {
    /** How a request ended stays said about a clip. */
    hold: (clipId, key) => void held.set(clipId, key),
    /** A clip is asked for again: what was said about it goes when the new request speaks. */
    release: (clipId) => void held.delete(clipId),
    remember: (key, made) => void known.set(key, made),
    /** A person removed a take: it is not put back by itself. */
    forget(takeKey) {
      for (const [key, made] of [...known]) if (made.key === takeKey) known.delete(key);
    },
    /** Drop what is said about clips that moved on, and put back what clips lost. */
    check(needs) {
      const wanted = new Map(needs.map((need) => [need.clipId, need]));
      for (const [clipId, key] of [...held]) {
        const need = wanted.get(clipId);
        if (need && flightKey(need) === key) continue;
        held.delete(clipId);
        deps.note(clipId, null);
      }
      for (const need of needs) {
        const made = known.get(flightKey(need));
        if (made) deps.restore?.(need, made);
      }
    },
  };
}
