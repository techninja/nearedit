/**
 * Effects made of moving air: a whoosh that passes, a riser that builds to
 * a moment, a downer that falls away from one. Each is noise through a
 * filter that sweeps — the riser and the downer with a tone that climbs or
 * drops with it. Isomorphic and pure.
 * @module utils/music/sfx/air
 */

import { frameOf, partOf, songOf } from './frame.js';
import { brighter, rootOf, shifted } from './settings.js';

/** @typedef {import('./settings.js').SfxSettings} SfxSettings */
/** @typedef {{ song: Record<string, any>, moment: number }} Built - `moment`:
 *   seconds into the song at which the effect is at its point */

/** What every air patch shares: one voice of white noise, no key tracking. */
const NOISE = { osc1Wave: 'noise', osc1Level: 1, keyTrack: 0, velocity: 0, voices: 1 };

/**
 * A whoosh: a band of noise that sweeps up and back while it swells and
 * dies — once on the left, a moment later on the right, so it passes by.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function whoosh(s) {
  const frame = frameOf(s.length);
  const L = s.length;
  const cutoff = 240 * brighter(s) * shifted(s);
  /** @param {number} at - Share of the length at which this side peaks */
  const side = (at) => ({
    ...NOISE,
    ...{ filterType: 'bandpass', cutoff, resonance: 0.32, filterEnv: 4.4 },
    ...{ filterAttack: at * L, filterDecay: 1.15 * L, filterSustain: 0, filterRelease: 0.3 * L },
    ...{ attack: at * L, decay: 0.85 * L, sustain: 0, release: 0.25 * L },
  });
  const note = [[0, frame.beat(L), 60, 1]];
  const mix = { volume: 1, reverb: 0.22 };
  return {
    moment: L / 2,
    song: songOf(frame, s, 0.35, { volume: 1.22, reverb: { size: 0.4, decay: 0.3 } }, [
      partOf('Air left', side(0.42), note, { ...mix, pan: -0.7 }),
      partOf('Air right', side(0.58), note, { ...mix, pan: 0.7 }),
    ]),
  };
}

/**
 * A riser: noise whose band climbs and a tone that climbs an octave with
 * it, both growing, with a flutter that grows too — and gone at the end.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function riser(s) {
  const frame = frameOf(s.length);
  const L = s.length;
  const bright = brighter(s);
  const grow = { attack: L, decay: 0.2, sustain: 1, release: 0.05 };
  const flutter = { lfoWave: 'triangle', lfoRate: 11, lfoFade: Math.min(5, L), lfoAmp: 0.4 };
  const air = {
    ...NOISE,
    ...{
      filterType: 'bandpass',
      cutoff: 320 * bright * shifted(s),
      resonance: 0.4,
      filterEnv: 4.6,
    },
    ...{ filterAttack: L, filterDecay: 0.2, filterSustain: 1, filterRelease: 0.05 },
    ...grow,
    ...flutter,
  };
  const tone = {
    ...{ osc1Wave: 'saw', osc1Level: 0.7, osc2Wave: 'saw', osc2Level: 0.6, osc2Detune: 4 },
    ...{ unison: 3, detune: 7, spread: 0.8, velocity: 0, voices: 1 },
    ...{ filterType: 'lowpass24', cutoff: 420 * bright, resonance: 0.25, keyTrack: 0.5 },
    ...{ filterEnv: 3.4, filterAttack: L, filterDecay: 0.2, filterSustain: 1, filterRelease: 0.05 },
    ...grow,
    ...flutter,
    ...{ pitchEnv: -12, pitchTime: L },
  };
  const length = frame.beat(L);
  return {
    moment: L,
    song: songOf(frame, s, 0.6, { volume: 0.98, reverb: { size: 0.6, decay: 0.4 } }, [
      partOf('Air', air, [[0, length, 60, 1]], { volume: 1, reverb: 0.3 }),
      partOf('Tone', tone, [[0, length, rootOf(s, 5), 1]], { volume: 0.5, reverb: 0.3 }),
    ]),
  };
}

/**
 * A downer: the riser's opposite — it starts open and loud, the band closes
 * and a tone drops two octaves while everything dies away.
 * @param {SfxSettings} s
 * @returns {Built}
 */
export function downer(s) {
  const frame = frameOf(s.length);
  const L = s.length;
  const fall = { attack: 0.004, decay: 1.2 * L, sustain: 0, release: 0.2 };
  const air = {
    ...NOISE,
    ...{ filterType: 'lowpass24', cutoff: 160 * brighter(s), resonance: 0.3, filterEnv: 6 },
    ...{ filterAttack: 0.002, filterDecay: 1.3 * L, filterSustain: 0, filterRelease: 0.2 },
    ...fall,
  };
  const tone = {
    ...{ osc1Wave: 'triangle', osc1Level: 0.9, osc2Wave: 'sine', osc2Level: 0.5, osc2Pitch: -12 },
    ...{ cutoff: 1400 * brighter(s), resonance: 0.1, keyTrack: 0.3, velocity: 0, voices: 1 },
    ...{ drive: 0.25, pitchEnv: 24, pitchTime: 0.7 * L },
    ...fall,
  };
  const length = frame.beat(L);
  return {
    moment: 0,
    song: songOf(frame, s, 0.4, { volume: 0.93, reverb: { size: 0.6, decay: 0.4 } }, [
      partOf('Air', air, [[0, length, 60, 1]], { volume: 0.9, reverb: 0.25 }),
      partOf('Tone', tone, [[0, length, rootOf(s, 2), 1]], { volume: 0.8, reverb: 0.15 }),
    ]),
  };
}
