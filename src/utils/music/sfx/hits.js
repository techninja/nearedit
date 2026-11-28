/**
 * Effects that are a moment: an impact with a long low end, a small dry
 * thud, a pop and a tick. Each is a sine whose pitch moves fast at the
 * start, with a burst of noise for its edge. Isomorphic and pure.
 * @module utils/music/sfx/hits
 */

import { frameOf, partOf, songOf } from './frame.js';
import { brighter, rootOf, shifted } from './settings.js';

/** @typedef {import('./settings.js').SfxSettings} SfxSettings */
/** @typedef {import('./air.js').Built} Built */

/** A burst: at once, then gone. */
const struck = (/** @type {number} */ decay) => ({
  attack: 0.001,
  decay,
  sustain: 0,
  release: decay,
});
const ONE = { velocity: 0, voices: 1 };
const NOISE = { osc1Wave: 'noise', osc1Level: 1, keyTrack: 0, ...ONE };

/**
 * An impact: a low boom that drops into its note, a thump an octave above
 * it and a crack of noise that closes at once, in a large room. `length`
 * is how long the boom rings.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function impact(s) {
  const frame = frameOf(0.5);
  const ring = s.length;
  const root = rootOf(s, 1) + (rootOf(s, 1) < 31 ? 12 : 0);
  const boom = {
    ...{ osc1Wave: 'sine', osc1Level: 1, cutoff: 700, resonance: 0, keyTrack: 0, ...ONE },
    ...{ drive: 0.55, pitchEnv: 19, pitchTime: 0.07 },
    ...{ attack: 0.001, decay: 0.9 * ring, sustain: 0, release: 0.5 * ring },
  };
  const thump = {
    ...{ osc1Wave: 'triangle', osc1Level: 1, cutoff: 1200, keyTrack: 0, ...ONE },
    ...{ pitchEnv: 9, pitchTime: 0.04, ...struck(0.3) },
  };
  const crack = {
    ...NOISE,
    ...{ filterType: 'lowpass24', cutoff: 420 * brighter(s), resonance: 0.1, filterEnv: 4.6 },
    ...{ filterAttack: 0.001, filterDecay: 0.14, filterSustain: 0, filterRelease: 0.14 },
    ...struck(0.32),
  };
  const held = frame.beat(0.45);
  return {
    moment: 0,
    song: songOf(frame, s, ring, { volume: 1.19, reverb: { size: 0.85, decay: 0.55 } }, [
      partOf('Boom', boom, [[0, held, root, 1]], { volume: 1.1, reverb: 0.15 }),
      partOf('Thump', thump, [[0, held, root + 12, 1]], { volume: 0.7, reverb: 0.35 }),
      partOf('Crack', crack, [[0, held, 60, 1]], { volume: 0.75, reverb: 0.6 }),
    ]),
  };
}

/**
 * A thud: a soft low knock and a tap of dull noise — small, dry, over in a
 * fifth of a second.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function thud(s) {
  const frame = frameOf(0.5);
  const knock = {
    ...{
      osc1Wave: 'sine',
      osc1Level: 1,
      cutoff: 600 * brighter(s),
      resonance: 0,
      keyTrack: 0,
      ...ONE,
    },
    ...{ drive: 0.3, pitchEnv: 12, pitchTime: 0.03, ...struck(0.16) },
  };
  const tap = {
    ...NOISE,
    ...{ filterType: 'lowpass24', cutoff: 650, resonance: 0, ...struck(0.035) },
  };
  const held = frame.beat(0.2);
  return {
    moment: 0,
    song: songOf(frame, s, 0.15, { volume: 1.3 }, [
      partOf('Knock', knock, [[0, held, 43 + Math.round(s.pitch), 1]], { volume: 1.3 }),
      partOf('Tap', tap, [[0, held, 60, 1]], { volume: 0.65 }),
    ]),
  };
}

/**
 * A pop: a clean sine that jumps up more than an octave in a twentieth of
 * a second and is gone — a bubble.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function pop(s) {
  const frame = frameOf(0.5);
  const bubble = {
    ...{ osc1Wave: 'sine', osc1Level: 1, cutoff: 9000, resonance: 0, keyTrack: 0, ...ONE },
    ...{ pitchEnv: -16, pitchTime: 0.05 },
    ...{ attack: 0.002, decay: 0.12, sustain: 0, release: 0.08 },
  };
  return {
    moment: 0,
    song: songOf(frame, s, 0.1, { volume: 1.28, reverb: { size: 0.2, decay: 0.2 } }, [
      partOf('Pop', bubble, [[0, frame.beat(0.15), 79 + Math.round(s.pitch), 1]], {
        ...{ volume: 1, reverb: 0.12 },
      }),
    ]),
  };
}

/**
 * A tick: a few milliseconds of high, narrow noise and the click of a sine
 * falling through two octaves.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function tick(s) {
  const frame = frameOf(0.5);
  const cutoff = 5200 * brighter(s, 1.5) * shifted(s);
  const hiss = {
    ...NOISE,
    ...{ filterType: 'bandpass', cutoff, resonance: 0.5, ...struck(0.022) },
  };
  const click = {
    ...{ osc1Wave: 'sine', osc1Level: 1, cutoff: 12000, resonance: 0, keyTrack: 0, ...ONE },
    ...{ pitchEnv: 24, pitchTime: 0.006, ...struck(0.014) },
  };
  const held = frame.beat(0.05);
  return {
    moment: 0,
    song: songOf(frame, s, 0, { volume: 1.4 }, [
      partOf('Hiss', hiss, [[0, held, 60, 1]], { volume: 1 }),
      partOf('Click', click, [[0, held, 84 + Math.round(s.pitch), 1]], { volume: 0.7 }),
    ]),
  };
}
