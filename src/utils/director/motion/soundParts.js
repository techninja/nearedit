/**
 * Parts of the rules by which a motion piece gets its sound (`sound.js`):
 * the pitch that keeps an accent in the key, and the riser into the
 * closing scene. Isomorphic and pure.
 * @module utils/director/motion/soundParts
 */

import { pitchClass } from '#utils/music/theory/names.js';
import { scaleSteps } from '#utils/music/theory/scales.js';

/** @typedef {import('./sound.js').Cue} Cue */
/** @typedef {import('./sound.js').Sound} Sound */
/** @typedef {import('./sound.js').SoundOptions} SoundOptions */

/** A riser: seconds at least and at most, and the share of the scene before it may take. */
const RISER = { least: 0.6, most: 2.5, share: 0.6, volume: 0.45 };
/** Seconds a whoosh rings on after its length. */
const WHOOSH_TAIL = 0.35;

/**
 * The pitch that puts an accent on a note of the key: scene after scene
 * the accents walk the key's pentatonic scale, so together they are a
 * small figure and none is a wrong note under a score in that key.
 * @param {string} effect - `chime` plays the key note at pitch 0, `slide`
 *   its fifth, `pop` a G whatever the key
 * @param {number} step - Which note of the five
 * @param {{ key: string, scale: string }} opts
 * @returns {number} Semitones, −6 … 5
 */
export function tuned(effect, step, opts) {
  const five = scaleSteps(opts.scale).includes(4) ? [0, 2, 4, 7, 9] : [0, 3, 5, 7, 10];
  const degree = five[((step % 5) + 5) % 5];
  const home = { slide: 7, pop: 7 - Math.max(0, pitchClass(opts.key)) }[effect] ?? 0;
  const away = (((degree - home) % 12) + 12) % 12;
  return away > 5 ? away - 12 : away;
}

/**
 * The riser into the closing scene: it grows through the end of the scene
 * before and stops where the closing scene begins.
 * @param {Cue[]} cues
 * @param {Sound[]} sounds - The whooshes placed so far
 * @param {number} scenes
 * @param {SoundOptions} opts
 * @returns {Sound|null} null for a piece of one scene, and when the scene
 *   before the closing one leaves no room
 */
export function riserInto(cues, sounds, scenes, opts) {
  const { fps, key, scale } = opts;
  const last = cues.filter((cue) => cue.scene === scenes - 1);
  const before = cues.filter((cue) => cue.scene === scenes - 2);
  if (scenes < 2 || !last.length || !before.length) return null;
  const into = Math.min(...last.map((cue) => cue.frame));
  const from = Math.min(...before.map((cue) => cue.frame));
  // Not before the whoosh of the scene it grows in has passed.
  const busy = sounds.filter((sound) => sound.effect === 'whoosh' && sound.scene === scenes - 2);
  const free = Math.max(
    from,
    ...busy.map((sound) => sound.frame + (sound.settings.length + WHOOSH_TAIL) * fps),
  );
  const room = Math.min((into - from) * RISER.share, into - free) / fps;
  const length = Math.floor(Math.min(RISER.most, room) * fps) / fps;
  if (length < RISER.least) return null;
  const whoosh = sounds.some((sound) => sound.effect === 'whoosh' && sound.scene === scenes - 1);
  return {
    ...{ row: 'effects', effect: 'riser', scene: scenes - 1, volume: RISER.volume },
    settings: { length, key, scale },
    frame: into - Math.round(length * fps),
    // Where a whoosh takes over, the riser is cut on its moment; else it rings out.
    ...(whoosh && { endFrame: into }),
    label: 'Riser',
  };
}
