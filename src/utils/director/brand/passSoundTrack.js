/**
 * Where the sounds of a brand pass live and how they are found again: music
 * clips marked `brand:sting` and `brand:whoosh`, on an audio track of the
 * pass's own (`Brand sound`). The pass never leaves two clips fighting over
 * one stretch of it: a sound that would run into the next ends there.
 * Isomorphic and pure.
 * @module utils/director/brand/passSoundTrack
 */

import {
  addTrack,
  insertMusicClip,
  isMusicClip,
  newClipIds,
  setClipFades,
  tracksOfType,
  trimClipEnd,
  updateClip,
} from '#utils/edl/index.js';
import { MARKS, TRACKS } from './marks.js';
import { blocker } from './place.js';

/** @typedef {import('#utils/edl/types.js').Edl} Edl */
/** @typedef {import('./pass.js').PassState} PassState */

/**
 * The sounds a pass placed, as something — on every track, locked ones
 * too: what is there is there, and is not placed again.
 * @param {Edl} edl
 * @param {string} mark
 * @returns {{ clip: any, track: any }[]} In time order
 */
export function markedSound(edl, mark) {
  return edl.tracks
    .flatMap((track) =>
      track.clips
        .filter((clip) => clip.intent === mark && isMusicClip(clip))
        .map((clip) => ({ clip, track })),
    )
    .sort((a, b) => a.clip.timelineStart - b.clip.timelineStart);
}

/**
 * The pass's audio track: the one that holds its sounds, else an unlocked,
 * empty audio track of that name, else a new one — the first of the audio
 * tracks, right under the picture; the tracks that were there keep their order.
 * @param {Edl} edl
 * @returns {{ edl: Edl, trackId: string }}
 */
export function soundTrack(edl) {
  const audio = tracksOfType(edl, 'audio').filter((track) => !track.locked);
  /** @type {string[]} */
  const marks = [MARKS.sting, MARKS.whoosh];
  const used = audio.find((track) => track.clips.some((clip) => marks.includes(clip.intent)));
  const spare = audio.find((track) => track.name === TRACKS.sound && !track.clips.length);
  if (used || spare) return { edl, trackId: (used || spare).trackId };
  const added = addTrack(edl, 'audio', { position: 'top', name: TRACKS.sound });
  return { edl: added, trackId: tracksOfType(added, 'audio')[0].trackId };
}

/** Shortest stretch of a sound worth keeping, and the longest fade it is let go with, seconds. */
const LEAST = 0.2;

/**
 * End a clip at a time, let go over a fifth of a second at most.
 * @param {Edl} edl
 * @param {any} clip
 * @param {number} end
 * @returns {Edl}
 */
function endAt(edl, clip, end) {
  const fadeOut = Math.min(LEAST, (end - clip.timelineStart) / 3);
  return setClipFades(trimClipEnd(edl, clip.clipId, end), clip.clipId, { fadeOut });
}

/**
 * Put one sound on the pass's track. Its sounds never fight over a stretch
 * of it: one that still rings where the new one starts ends there, and the
 * new one ends where the next begins.
 * @param {PassState} state
 * @param {{ song: any, time: number, mark: string, label: string, volume: number,
 *   until?: number }} sound - `until`: where it must end at the latest
 * @returns {boolean} Whether it was placed: not where under a fifth of a
 *   second would be left of it, or of the sound before it
 */
export function put(state, { song, time, mark, label, volume, until }) {
  const where = soundTrack(state.doc);
  const track = where.edl.tracks.find((entry) => entry.trackId === where.trackId);
  // The sound that still rings here gives way…
  const ringing = track.clips.find(
    (clip) => clip.timelineStart < time - 1e-6 && clip.timelineEnd > time + 1e-6,
  );
  if (ringing && time - ringing.timelineStart < LEAST) return false;
  const base = ringing ? endAt(where.edl, ringing, time) : where.edl;
  const opts = { time, trackId: where.trackId, label, autoCrossfade: false };
  const added = insertMusicClip(base, song, opts);
  const [clipId] = newClipIds(base, added);
  if (!clipId) return false;
  let doc = updateClip(added, clipId, { intent: mark, volume });
  const made = doc.tracks.flatMap((entry) => entry.clips).find((clip) => clip.clipId === clipId);
  // …and this one ends where the next begins.
  const next = blocker(track, made.timelineStart + 1e-3, made.timelineEnd, ringing?.clipId);
  const end = Math.min(until ?? Infinity, next ? next.timelineStart : Infinity);
  if (end < made.timelineEnd - 1e-6) {
    if (end - made.timelineStart < LEAST) return false;
    doc = endAt(doc, made, end);
  }
  state.doc = doc;
  return true;
}
