/**
 * The sound of a motion piece: what happens in its pictures, read from the
 * schedule (`shots.js`) as cues, handed to the rules
 * (`#utils/director/motion/sound.js`) and written out as music clips — each
 * a tiny song of NearEdit's own synth (`#utils/music/sfx`), on two audio
 * rows of their own. Nothing here is a file: a clip carries its song, and
 * is rendered where every music clip is.
 * Reference: docs/app-spec/DIRECTOR-MOTION.md § Sound.
 * @module api/director/motion/sound
 */

import { motionSounds } from '#utils/director/motion/sound.js';
import { createClip } from '#utils/edl/factory.js';
import { SFX_INTENT, sfxSong } from '#utils/music/sfx/index.js';
import { songSeconds } from '#utils/music/timing.js';

/** The audio rows of a motion fragment that has sound, in order. */
export const SOUND_ROWS = ['Sound effects', 'Sound accents'];
/** Longest fade with which a sound that is cut short is let go, seconds. */
const LET_GO = 0.25;

/**
 * What can be heard in a piece: every change of scene — a cut is one that
 * takes no time — and every title as it starts to arrive.
 * @param {import('./shots.js').Shot[]} shots
 * @returns {import('#utils/director/motion/sound.js').Cue[]}
 */
export function soundCues(shots) {
  return shots.flatMap((shot) => {
    const { scene, index } = shot;
    return [
      {
        ...{ what: /** @type {'transition'} */ ('transition'), scene: index },
        ...{ frame: shot.startF, frames: shot.inF, style: scene.transition },
      },
      {
        ...{ what: /** @type {'title'} */ ('title'), scene: index, frame: shot.textF },
        ...{ style: scene.textAnimation, kind: scene.kind || 'scene' },
      },
    ];
  });
}

/**
 * The fade a sound ends with. One that is cut on its moment — a riser where
 * its whoosh takes over — keeps its build to the last frame; one that the
 * next sound or the end of the piece cuts short is let go more gently.
 * @param {{ endFrame?: number }} sound
 * @param {boolean} cut - It ends before its song does
 * @param {number} seconds - Length of its clip
 * @param {number} fps
 * @returns {number} Seconds
 */
export function letGo(sound, cut, seconds, fps) {
  if (!cut) return 0;
  return sound.endFrame === undefined ? Math.min(LET_GO, seconds / 3) : 1 / fps;
}

/**
 * "2 whooshes, 3 accents and a riser".
 * @param {{ effect: string }[]} sounds
 * @returns {string}
 */
function counted(sounds) {
  const count = (/** @type {(effect: string) => boolean} */ is) =>
    sounds.filter((sound) => is(sound.effect)).length;
  const say = (/** @type {number} */ n, /** @type {string} */ one, /** @type {string} */ many) =>
    n === 1 ? `1 ${one}` : `${n} ${many}`;
  const whooshes = count((effect) => effect === 'whoosh');
  const risers = count((effect) => effect === 'riser');
  const accents = sounds.length - whooshes - risers;
  const parts = [
    ...(whooshes ? [say(whooshes, 'whoosh', 'whooshes')] : []),
    ...(accents ? [say(accents, 'accent', 'accents')] : []),
    ...(risers ? ['a riser into the closing scene'] : []),
  ];
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
    : parts.join('');
}

/**
 * The audio rows of a piece.
 * @param {import('./shots.js').Shot[]} shots
 * @param {{ fps: number, seed: number|string, totalF: number, key: string, scale: string }} opts
 * @returns {{ tracks: { type: 'audio', index: number, name: string, clips: any[] }[],
 *   notes: string[] }}
 */
export function soundTracks(shots, opts) {
  const { fps, totalF, key, scale } = opts;
  const sounds = motionSounds(soundCues(shots), { ...opts, frames: totalF });
  /** @type {any[][]} */
  const rows = [[], []];
  const placed = [];
  for (const [row, name] of [
    ['effects', 0],
    ['accents', 1],
  ]) {
    const own = sounds.filter((sound) => sound.row === row);
    own.forEach((sound, i) => {
      const song = sfxSong(sound.effect, sound.settings);
      const whole = sound.frame + Math.max(1, Math.floor(songSeconds(song) * fps + 1e-6));
      // It ends with its song — or sooner: where the next on its row begins, where it
      // gives way to a whoosh, where the piece ends.
      const next = own[i + 1]?.frame ?? Infinity;
      const endF = Math.min(whole, next, sound.endFrame ?? Infinity, totalF);
      if (endF - sound.frame < 2) return;
      const seconds = (endF - sound.frame) / fps;
      rows[name].push(
        createClip({
          ...{ timelineStart: sound.frame / fps, timelineEnd: endF / fps },
          ...{ sourceIn: 0, sourceOut: seconds, placeholder: true },
          music: { song, key: '' },
          ...{ intent: SFX_INTENT, label: sound.label, volume: sound.volume },
          fadeOut: letGo(sound, endF < whole, seconds, fps),
        }),
      );
      placed.push(sound);
    });
  }
  const tracks = SOUND_ROWS.map((name, index) => ({
    ...{ type: /** @type {'audio'} */ ('audio'), index, name, clips: rows[index] },
  }));
  if (!placed.length) return { tracks, notes: [] };
  const mode = scale === 'major' || scale === 'minor' ? ` ${scale}` : ` (${scale})`;
  return {
    tracks,
    notes: [
      `Sound: ${counted(placed)}, written for NearEdit’s own synth in ${key}${mode} — music ` +
        'clips on two audio tracks that can be moved, trimmed and opened like any other. ' +
        'Switch “Sound” off in the form for a silent piece.',
    ],
  };
}
