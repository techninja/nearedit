/**
 * Effects that are a chord of the key: a swell that fades in and is cut,
 * and a sting — a chord that is struck and blooms. Isomorphic and pure.
 * @module utils/music/sfx/chords
 */

import { frameOf, partOf, presetPart, songOf } from './frame.js';
import { brighter, colourOf, rootOf, shifted } from './settings.js';

/** @typedef {import('./settings.js').SfxSettings} SfxSettings */
/** @typedef {import('./air.js').Built} Built */

/**
 * A swell: an open chord of the key — key note, fifth, octave and third —
 * fading in while its filter opens, under a rising hiss; cut at the end.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function swell(s) {
  const frame = frameOf(s.length);
  const L = s.length;
  const { third, fifth } = colourOf(s);
  const root = rootOf(s, 3);
  const grow = { attack: L, decay: 0.2, sustain: 1, release: 0.12 };
  const chord = {
    ...{ osc1Wave: 'saw', osc1Level: 0.8, osc2Wave: 'saw', osc2Level: 0.5, osc2Detune: 7 },
    ...{ unison: 3, detune: 16, spread: 0.9, velocity: 0, voices: 6 },
    ...{ filterType: 'lowpass24', cutoff: 260 * brighter(s, 3), resonance: 0.15, keyTrack: 1 },
    ...{ filterEnv: 3.6, filterAttack: L, filterDecay: 0.2, filterSustain: 1, filterRelease: 0.1 },
    ...grow,
  };
  const hiss = {
    ...{ osc1Wave: 'noise', osc1Level: 1, keyTrack: 0, velocity: 0, voices: 1 },
    ...{ filterType: 'highpass', cutoff: 2400 * shifted(s), resonance: 0.1, filterEnv: 1.5 },
    ...{ filterAttack: L, filterDecay: 0.2, filterSustain: 1, filterRelease: 0.1 },
    ...grow,
  };
  const length = frame.beat(L);
  const notes = [0, fifth, 12, 12 + third].map((up) => [0, length, root + up, 1]);
  return {
    moment: L,
    song: songOf(frame, s, 1, { volume: 0.42, reverb: { size: 0.7, decay: 0.5 } }, [
      partOf('Chord', chord, notes, { volume: 0.7, reverb: 0.4 }),
      partOf('Hiss', hiss, [[0, length, 60, 1]], { volume: 0.3 * brighter(s, 1.6), reverb: 0.4 }),
    ]),
  };
}

/**
 * A sting: the key's chord struck low, a pad that blooms under it and
 * three bells that climb the chord to the key note — a brand's two seconds.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function sting(s) {
  const frame = frameOf(s.length);
  const L = s.length;
  const { third, fifth } = colourOf(s);
  const root = rootOf(s, 3);
  const length = frame.beat(L);
  const struck = [0, fifth, 12, 12 + third].map((up) => [0, length, root + up, 0.8]);
  const held = [
    [0, length, root, 0.7],
    [0, length, root + fifth, 0.6],
  ];
  const climb = [third, fifth, 12].map((up, i) => [
    frame.beat(L * (0.16 + 0.17 * i)),
    frame.beat(0.3),
    root + 24 + up,
    0.55 + 0.15 * i,
  ]);
  // The electric piano's bite is its FM: a brighter sting bites harder.
  const open = { cutoff: 5000 * brighter(s), fm: 0.3 * brighter(s, 1.5) };
  const bloom = { attack: 0.3 * L, release: 1.4, cutoff: 700 * brighter(s, 3) };
  return {
    moment: 0,
    song: songOf(frame, s, 2.2, { volume: 0.75, reverb: { size: 0.75, decay: 0.6 } }, [
      presetPart('Chord', 'keys', open, struck, { volume: 0.8, reverb: 0.35 }),
      presetPart('Pad', 'pad', bloom, held, { volume: 0.6, reverb: 0.4 }),
      presetPart('Bells', 'bell', {}, climb, { volume: 0.6, reverb: 0.5, delay: 0.15 }),
    ]),
  };
}
