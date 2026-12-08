/**
 * The sound of a motion piece, by rule. A piece is silent pictures until
 * something is heard where something happens: a whoosh on each transition,
 * a small accent as a title arrives, a riser into the closing card. This
 * module decides which effect, when, how long, at what pitch and how loud —
 * from the piece's own cues (where its transitions and titles fall, in
 * frames), the seed and a key — and nothing else: the same cues give the
 * same sounds. Reference: docs/app-spec/DIRECTOR-MOTION.md § Sound.
 * Isomorphic and pure.
 * @module utils/director/motion/sound
 */

import { hash, seedOf } from '#utils/compose/random.js';
import { riserInto, tuned } from './soundParts.js';

/**
 * @typedef {Object} Cue - Something in the picture that may be heard
 * @property {'transition'|'title'} what
 * @property {number} scene - The scene it belongs to, from 0
 * @property {number} frame - A transition's first frame — where its scene
 *   begins; the frame a title starts to arrive on
 * @property {number} [frames] - A transition's length; 0 for a cut
 * @property {string} [style] - A transition's kind (`fade`, `wipe`…), or
 *   the animation a title arrives with (`slide-up`, `scale`…)
 * @property {string} [kind] - A title's scene: `intro`, `outro`… (a card
 *   of the brand kit), or an ordinary `scene`
 *
 * @typedef {Object} Sound - One effect to place
 * @property {'effects'|'accents'} row - The audio row it goes on
 * @property {string} effect - An id of `SFX`
 * @property {Record<string, any>} settings - For `sfxSong`
 * @property {number} frame - The frame its clip starts on
 * @property {number} [endFrame] - The frame its clip must end by, when it is
 *   cut short (a riser gives way to the whoosh it leads into)
 * @property {number} volume - Of its clip
 * @property {string} label - What the clip is called
 * @property {number} scene
 *
 * @typedef {Object} SoundOptions
 * @property {number} fps
 * @property {number|string} seed
 * @property {string} key - The key the tuned effects are in
 * @property {string} scale
 * @property {number} frames - Length of the piece: nothing sounds past it
 */

/** How loud the clips are: effects sit under a score, accents under the effects. */
export const LEVELS = Object.freeze({ whoosh: 0.63, accent: 0.5, sting: 0.6 });
/** The accent a title arrives with, by its animation. */
const ACCENTS = { scale: 'pop', typewriter: 'tick', fade: 'chime', blur: 'chime', none: 'thud' };
/** How bright a transition's whoosh is: a fade is soft, a wipe has an edge. */
const BRIGHT = { fade: 0.32, wipe: 0.62, radial: 0.5, iris: 0.55, clock: 0.45 };
/** Semitones the whooshes of a piece are apart, in turn: no two neighbours alike. */
const TURNS = [0, -3, 2, -5, 4];
/**
 * The sounds of a piece.
 * @param {Cue[]} cues
 * @param {SoundOptions} opts
 * @returns {Sound[]} In the order of their frames
 */
export function motionSounds(cues, opts) {
  const { fps, key, scale } = opts;
  const seed = seedOf(opts.seed);
  const turn = hash(seed, 31);
  const scenes = Math.max(0, ...cues.map((cue) => cue.scene)) + 1;
  /** @type {Sound[]} */
  const sounds = [];
  const transitions = cues.filter((cue) => cue.what === 'transition' && cue.frames >= 2);
  for (const cue of transitions) {
    // A piece opens from black: that is no change of scene, and gets no whoosh.
    if (cue.scene === 0) continue;
    const length = Math.max(0.2, cue.frames / fps);
    sounds.push({
      ...{ row: 'effects', effect: 'whoosh', scene: cue.scene, volume: LEVELS.whoosh },
      settings: {
        length,
        pitch: TURNS[(turn + cue.scene) % TURNS.length],
        brightness: BRIGHT[cue.style] ?? 0.5,
      },
      // Loudest half-way through the transition: it starts where the transition does.
      frame: Math.max(0, Math.round(cue.frame + cue.frames / 2 - (length * fps) / 2)),
      label: 'Whoosh',
    });
  }
  for (const cue of cues.filter((one) => one.what === 'title')) {
    const closing = scenes > 1 && cue.scene === scenes - 1;
    const slide = String(cue.style).startsWith('slide');
    let effect = slide ? 'slide' : ACCENTS[cue.style] || 'chime';
    if (cue.kind === 'intro') effect = 'sting';
    else if (closing) effect = 'shimmer';
    const tunable = ['pop', 'slide', 'chime'].includes(effect);
    sounds.push({
      ...{ row: 'accents', effect, scene: cue.scene, frame: cue.frame },
      settings: { key, scale, ...(tunable && { pitch: tuned(effect, turn + cue.scene, opts) }) },
      volume: effect === 'sting' ? LEVELS.sting : LEVELS.accent,
      label: effect[0].toUpperCase() + effect.slice(1),
    });
  }
  const riser = riserInto(cues, sounds, scenes, opts);
  if (riser) sounds.push(riser);
  return sounds.sort((a, b) => a.frame - b.frame || a.row.localeCompare(b.row));
}
