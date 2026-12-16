/**
 * Effects with a pitch, tuned to a key: a chime, a shimmer that runs up
 * and a slide into a note. Isomorphic and pure.
 * @module utils/music/sfx/tones
 */

import { frameOf, partOf, presetPart, songOf } from './frame.js';
import { brighter, colourOf, rootOf } from './settings.js';

/** @typedef {import('./settings.js').SfxSettings} SfxSettings */
/** @typedef {import('./air.js').Built} Built */

/**
 * A chime: the key note as a glass bell, with its fifth a little softer
 * and a breath later. `length` is how long it rings.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function chime(s) {
  const frame = frameOf(0.5);
  const root = rootOf(s, 5);
  const ring = { decay: 1.2 * s.length, release: 0.9 * s.length, cutoff: 9000 * brighter(s) };
  const held = frame.beat(0.4);
  const notes = [
    [0, held, root, 0.85],
    [frame.beat(0.03), held, root + colourOf(s).fifth, 0.5],
  ];
  return {
    moment: 0,
    song: songOf(frame, s, s.length, { volume: 0.62, reverb: { size: 0.7, decay: 0.55 } }, [
      presetPart('Bell', 'bell', ring, notes, { volume: 0.9, reverb: 0.45 }),
    ]),
  };
}

/**
 * A shimmer: seven small, high bells running up the key's pentatonic scale,
 * each a little louder, echoing in a wide room.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function shimmer(s) {
  const frame = frameOf(s.length);
  const { pentatonic } = colourOf(s);
  const root = rootOf(s, 6);
  const count = 7;
  const notes = Array.from({ length: count }, (_, i) => [
    frame.beat((s.length * i) / (count + 1)),
    frame.beat(0.3),
    root + pentatonic[i % 5] + 12 * Math.floor(i / 5),
    0.45 + (0.4 * i) / (count - 1),
  ]);
  const glass = { decay: 0.9, release: 0.7, cutoff: 9000 * brighter(s), lfoRate: 7, lfoAmp: 0.3 };
  const echo = {
    beats: Math.max(0.0625, frame.beat((s.length * 1.5) / (count + 1))),
    feedback: 0.4,
  };
  return {
    moment: 0,
    song: songOf(frame, s, 1.6, { volume: 1.03, reverb: { size: 0.8, decay: 0.6 }, delay: echo }, [
      presetPart('Bells', 'bell', glass, notes, { volume: 0.8, reverb: 0.5, delay: 0.35 }),
    ]),
  };
}

/**
 * A slide: one soft note that glides up a fifth into its pitch and dies
 * away. The glide takes a good quarter of `length`, the note rings for it.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function slide(s) {
  const frame = frameOf(0.5);
  const tone = {
    ...{ osc1Wave: 'saw', osc1Level: 0.7, osc2Wave: 'sine', osc2Level: 0.5 },
    ...{ cutoff: 650 * brighter(s), resonance: 0.15, keyTrack: 0.5, velocity: 0, voices: 1 },
    ...{ filterEnv: 1.6, filterAttack: 0.004, filterDecay: 0.25, filterSustain: 0.2 },
    ...{ attack: 0.006, decay: 1.1 * s.length, sustain: 0, release: 0.6 * s.length },
    ...{ pitchEnv: -7, pitchTime: 0.28 * s.length },
  };
  return {
    moment: 0,
    song: songOf(frame, s, s.length, { volume: 1.09, reverb: { size: 0.5, decay: 0.4 } }, [
      partOf('Slide', tone, [[0, frame.beat(0.4), rootOf(s, 4) + colourOf(s).fifth, 1]], {
        ...{ volume: 1, reverb: 0.25 },
      }),
    ]),
  };
}
