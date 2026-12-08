/**
 * The sound of "Made from nothing": a score, an effect wherever the
 * picture does something, and NearEdit's audio logo under its name.
 *
 * What is heard is read from the picture itself. The cues are found in the
 * document — a wipe whose `progress` is keyed is a transition, a clip on
 * the Titles track is a title arriving the way its `animateIn` says — and
 * handed to the rules the director's motion piece uses
 * (`#utils/director/motion/sound.js`): a whoosh on each transition, an
 * accent as each title arrives, a riser into the last scene. Every sound
 * is a music clip — a small song for NearEdit's own synth.
 * @module examples/made-from-nothing/sound
 */

import { motionSounds } from '#utils/director/motion/sound.js';
import { sfxSong } from '#utils/music/index.js';
import { LOGO_SOUND, logoSong } from '../logo-sting/sound.js';
import { SCORE, writeScore } from './score.js';

/** @typedef {ReturnType<typeof import('./kit.js').stage>} Stage */
/** @typedef {import('#utils/director/motion/sound.js').Cue} Cue */

/** The key of the effects: C major — the audio logo's, and the notes of the score's A minor. */
const KEY = { key: 'C', scale: 'major' };
/** How loud the audio logo's clip is, beside effects at about half. */
const LOGO_VOLUME = 0.7;

/**
 * What can be heard in a document: its transitions and its titles.
 * @param {import('#utils/edl/types.js').Edl} doc
 * @returns {Cue[]} In order; `scene` counts the transitions that came before
 */
export function cuesOf(doc) {
  const { fps } = doc;
  const frame = (/** @type {number} */ seconds) => Math.round(seconds * fps);
  /** @type {Cue[]} */
  const transitions = [];
  for (const clip of doc.tracks.flatMap((track) => track.clips)) {
    for (const effect of clip.effects.filter((one) => one.type === 'wipe')) {
      const keys = clip.keyframes[`effects.${effect.effectId}.progress`] || [];
      keys.slice(1).forEach((key, i) => {
        // A wipe that moves is a change of scene: it arrives, or uncovers the next.
        if (key.v === keys[i].v) return;
        const from = clip.timelineStart - clip.sourceIn + keys[i].t;
        const style = effect.params.shape === 'linear' ? 'wipe' : effect.params.shape;
        const frames = frame(key.t - keys[i].t);
        transitions.push({ what: 'transition', scene: 0, frame: frame(from), frames, style });
      });
    }
  }
  transitions.sort((a, b) => a.frame - b.frame);
  transitions.forEach((cue, i) => (cue.scene = i + 1));
  const titles = doc.tracks.find((track) => track.name === 'Titles').clips;
  /** @type {Cue[]} */
  const arrivals = titles.map((clip) => {
    const at = frame(clip.timelineStart);
    const scene = transitions.filter((cue) => cue.frame <= at).length;
    return { what: 'title', scene, frame: at, style: clip.text.animateIn.type, kind: 'scene' };
  });
  return [...transitions, ...arrivals].sort((a, b) => a.frame - b.frame);
}

/**
 * Lay the sound under the piece.
 * @param {Stage} s
 * @param {{ end?: number, skipLogoSting?: boolean }} [opts]
 */
export function sound(s, { end: forceEnd, skipLogoSting = false } = {}) {
  const doc = s.doc();
  const { fps } = doc;
  const end = forceEnd ?? Math.max(...doc.tracks.flatMap((track) => track.clips.map((c) => c.timelineEnd)));
  // The score: to the end of the piece, faded out over the ring of its last chord.
  const { fadeIn, fadeOut, volume } = SCORE;
  const score = writeScore(doc.markers);
  s.music('music', 0, score.song, { label: 'Score', until: end, volume, fadeIn, fadeOut });

  const cues = cuesOf(doc);
  const sounds = motionSounds(cues, { fps, seed: 1, ...KEY, frames: Math.round(end * fps) });
  const closing = Math.max(...cues.map((cue) => cue.scene));
  for (const [row, track] of [
    ['effects', 'sfx'],
    ['accents', 'accents'],
  ]) {
    const own = sounds.filter((one) => one.row === row);
    own.forEach((one, i) => {
      // The name on the end card gets the audio logo instead of an accent (below).
      if (row === 'accents' && one.scene === closing) return;
      const next = own[i + 1] ? own[i + 1].frame / fps : end;
      const until = Math.min(next, one.endFrame === undefined ? end : one.endFrame / fps, end);
      const { label, volume: level } = one;
      const song = sfxSong(one.effect, one.settings);
      // A riser is cut on its moment: it keeps its build to the last frame.
      const fadeOut = one.endFrame === undefined ? undefined : 1 / fps;
      const mix = { label, until, volume: level, intent: 'sfx', fadeOut };
      s.music(track, one.frame / fps, song, mix);
    });
  }
  // The audio logo: its first note on the frame the name starts to arrive.
  // Skipped when the logo sting scene brings its own audio logo.
  if (!skipLogoSting) {
    const name = cues.filter((cue) => cue.what === 'title').pop();
    const lead = (LOGO_SOUND.clips[0] - LOGO_SOUND.from) / fps;
    s.music('accents', name.frame / fps - lead, logoSong(), {
      ...{ label: 'Audio logo', until: end, volume: LOGO_VOLUME, intent: 'sfx' },
    });
  }
}
