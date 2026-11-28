/**
 * The sound of a brand pass: a short sting under the intro and a whoosh
 * under each stinger — sound effects of NearEdit's own synth, in the kit's
 * key (`tokens.sound`), as music clips on an audio track of the pass's own
 * (`Brand sound`). Like everything the pass places they are marked and
 * found again: a second pass doubles nothing, keeps a clip where the editor
 * left it, and takes a whoosh away when its stinger is gone.
 * Reference: docs/app-spec/DIRECTOR-BRAND.md § The brand pass. Isomorphic and pure.
 * @module utils/director/brand/passSound
 */

import { coverTime } from '#utils/brand/index.js';
import { deleteClips, newClipIds, updateSong } from '#utils/edl/index.js';
import { sfxSong } from '#utils/music/sfx/index.js';
import { MARKS, marked } from './marks.js';
import { markedSound, put } from './passSoundTrack.js';
import { kitSound } from './sound.js';

export { markedSound } from './passSoundTrack.js';

/** @typedef {import('./pass.js').PassState} PassState */

/** How loud the pass's sounds are: under a score, and under a voice. */
export const SOUND_LEVELS = Object.freeze({ sting: 0.55, whoosh: 0.5 });
/** Shortest and longest whoosh under a stinger, seconds. */
const WHOOSH = [0.3, 2];

/**
 * The sting under the intro.
 * @param {PassState} state
 * @param {{ key: string, scale: string }} sound - The kit's
 */
function sting(state, sound) {
  const [opening] = marked(state.doc, MARKS.intro);
  const [own] = markedSound(state.doc, MARKS.sting);
  const what = 'Sting under the intro';
  if (!opening) return;
  if (own) {
    // Kept where it is; a kit that changed its key is followed.
    const { key, scale } = own.clip.music.song;
    const stale = (key !== sound.key || scale !== sound.scale) && !own.track.locked;
    if (stale) state.doc = updateSong(state.doc, own.clip.clipId, sfxSong('sting', sound));
    const at = own.clip.timelineStart;
    return void state.log.push({ what, at, state: stale ? 'updated' : 'kept' });
  }
  const { timelineStart: time, timelineEnd: until } = opening.clip;
  const sung = { song: sfxSong('sting', sound), time, mark: MARKS.sting, label: 'Sting' };
  if (put(state, { ...sung, volume: SOUND_LEVELS.sting, until })) {
    state.log.push({ what, at: time, state: 'placed' });
  }
}

/**
 * A whoosh under every stinger, loudest where the stinger covers the frame.
 * @param {PassState} state
 */
function whooshes(state) {
  const frame = 1 / (Number(state.doc.fps) || 30);
  const wanted = new Set();
  for (const { clip } of marked(state.doc, MARKS.stinger)) {
    const { timelineStart: time, timelineEnd } = clip;
    const what = 'Whoosh under the stinger';
    const own = markedSound(state.doc, MARKS.whoosh).find(
      (one) => Math.abs(one.clip.timelineStart - time) < frame * 1.5,
    );
    if (own) {
      wanted.add(own.clip.clipId);
      state.log.push({ what, at: time, state: 'kept' });
      continue;
    }
    // A whoosh is loudest half-way: twice the time to the cover puts that on the cut.
    const cover = coverTime(clip.element.design, timelineEnd - time);
    const length = Math.min(WHOOSH[1], Math.max(WHOOSH[0], cover * 2));
    const song = sfxSong('whoosh', { length, brightness: 0.6 });
    const before = state.doc;
    const air = { song, time, mark: MARKS.whoosh, label: 'Whoosh', volume: SOUND_LEVELS.whoosh };
    if (!put(state, air)) continue;
    newClipIds(before, state.doc).forEach((id) => wanted.add(id));
    state.log.push({ what, at: time, state: 'placed' });
  }
  const gone = markedSound(state.doc, MARKS.whoosh).filter(
    ({ clip, track }) => !wanted.has(clip.clipId) && !track.locked,
  );
  for (const { clip } of gone) {
    state.log.push({ what: 'Whoosh', at: clip.timelineStart, state: 'removed' });
  }
  if (gone.length) {
    state.doc = deleteClips(
      state.doc,
      gone.map(({ clip }) => clip.clipId),
    );
  }
}

/**
 * The sounds of a pass. Run after the intro and the stingers are placed.
 * @param {PassState} state
 */
export function sounds(state) {
  sting(state, kitSound(state.kit));
  whooshes(state);
}
