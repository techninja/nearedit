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
 * empty audio track of that name, else a new one at the bottom.
 * @param {Edl} edl
 * @returns {{ edl: Edl, trackId: string }}
 */
export function soundTrack(edl) {
  const audio = tracksOfType(edl, 'audio').filter((track) => !track.locked);
  const marks = [MARKS.sting, MARKS.whoosh];
  const used = audio.find((track) => track.clips.some((clip) => marks.includes(clip.intent)));
  const spare = audio.find((track) => track.name === TRACKS.sound && !track.clips.length);
  if (used || spare) return { edl, trackId: (used || spare).trackId };
  const added = addTrack(edl, 'audio', { position: 'bottom', name: TRACKS.sound });
  return { edl: added, trackId: tracksOfType(added, 'audio').at(-1).trackId };
}

/**
 * Put one sound on the pass's track, when its stretch is free there.
 * @param {PassState} state
 * @param {{ song: any, time: number, mark: string, label: string, volume: number,
 *   until?: number }} sound - `until`: where it must end at the latest
 * @returns {boolean} Whether it was placed
 */
export function put(state, { song, time, mark, label, volume, until }) {
  const where = soundTrack(state.doc);
  const track = where.edl.tracks.find((entry) => entry.trackId === where.trackId);
  const opts = { time, trackId: where.trackId, label, autoCrossfade: false };
  const added = insertMusicClip(where.edl, song, opts);
  const [clipId] = newClipIds(where.edl, added);
  if (!clipId) return false;
  let doc = updateClip(added, clipId, { intent: mark, volume });
  const made = doc.tracks.flatMap((entry) => entry.clips).find((clip) => clip.clipId === clipId);
  const next = blocker(track, made.timelineStart, made.timelineEnd);
  const end = Math.min(until ?? Infinity, next ? next.timelineStart : Infinity);
  if (end < made.timelineEnd - 1e-6) {
    // Something follows: it ends there, let go over a fifth of a second at most.
    if (end - made.timelineStart < 0.2) return false;
    doc = trimClipEnd(doc, clipId, end);
    doc = setClipFades(doc, clipId, { fadeOut: Math.min(0.2, (end - made.timelineStart) / 3) });
  }
  state.doc = doc;
  return true;
}
