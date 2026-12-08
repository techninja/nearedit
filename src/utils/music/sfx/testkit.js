/**
 * Measuring a sound effect, for tests: nobody can listen to a test run, so
 * an effect is known by its numbers — when it starts and is over, where it
 * is loudest, how many times it strikes, where its energy sits. Not part of
 * the runtime API — import it from tests.
 * @module utils/music/sfx/testkit
 */

import { RATE, play } from '#utils/music/engine/testkit.js';
import { centroid, spectrum } from '#utils/music/engine/testkitSpectrum.js';

/** Samples of one window of the envelope: 5 ms. */
const WINDOW = 240;

/**
 * The level of a signal window by window.
 * @param {ArrayLike<number>} signal
 * @returns {number[]} RMS of every 5 ms
 */
export function envelope(signal) {
  const out = [];
  for (let at = 0; at + WINDOW <= signal.length; at += WINDOW) {
    let sum = 0;
    for (let i = 0; i < WINDOW; i++) sum += signal[at + i] * signal[at + i];
    out.push(Math.sqrt(sum / WINDOW));
  }
  return out;
}

/**
 * @typedef {Object} Shape
 * @property {number} seconds - Length of the whole song
 * @property {number} peak - Largest sample of either channel
 * @property {number} first - Largest of the first five samples
 * @property {number} tail - Largest sample of the last 30 ms before the
 *   renderer's own 20 ms fade
 * @property {number} mean - Its offset
 * @property {number} loudest - Seconds at which its level is highest
 * @property {number} begins - Seconds at which it comes within 20 dB of that
 * @property {number} over - Seconds after which it stays 40 dB below it
 * @property {number} centroid - Hz its energy is centred on, where it is loudest
 * @property {number} sweep - Octaves that centre moves from early in the
 *   sound (a sixth of the way through) to late in it (two thirds)
 * @property {number} strongest - Hz of its strongest frequency, where it is loudest
 * @property {number} tonal - Share of its energy, where it is loudest, held by
 *   its sixteen strongest frequencies: near 0 for noise, near 1 for a few tones
 * @property {number} width - How unlike its two channels are, 0 (mono) … 1
 */

/**
 * @param {Float64Array} magnitudes - A spectrum
 * @returns {number} The share of the energy in its sixteen strongest bins
 */
function tonality(magnitudes) {
  const power = Array.from(magnitudes, (value) => value * value);
  const all = power.reduce((sum, value) => sum + value, 0);
  const strongest = [...power].sort((a, b) => b - a).slice(0, 16);
  return all ? strongest.reduce((sum, value) => sum + value, 0) / all : 0;
}

/**
 * Render a song and measure it.
 * @param {any} song
 * @returns {Shape & { mono: Float64Array, left: Float64Array, right: Float64Array }}
 */
export function shapeOf(song) {
  const { left, right, mono, frames } = play(song);
  const levels = envelope(mono);
  const top = Math.max(...levels, 1e-12);
  const loudest = levels.indexOf(top);
  const last = levels.length - 1 - [...levels].reverse().findIndex((value) => value >= top / 100);
  let [peak, first, tail, total, apart, power] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < frames; i++) {
    const loud = Math.max(Math.abs(left[i]), Math.abs(right[i]));
    peak = Math.max(peak, loud);
    if (i < 5) first = Math.max(first, loud);
    if (i >= frames - 0.05 * RATE && i < frames - 0.02 * RATE) tail = Math.max(tail, loud);
    total += mono[i];
    apart += (left[i] - right[i]) ** 2;
    power += left[i] ** 2 + right[i] ** 2;
  }
  const over = ((last + 1) * WINDOW) / RATE;
  /** @param {number} at - Seconds @param {number} size @returns {number} Hz */
  const centre = (at, size) =>
    centroid(
      spectrum(mono, Math.max(0, Math.min(frames - size, at * RATE - size / 2)) / RATE, size),
    );
  const at = spectrum(mono, Math.max(0, (loudest * WINDOW) / RATE - 0.02), 8192);
  // A short sound is looked at through a short window, or it would all be one look.
  const size = over < 0.1 ? 256 : over < 0.4 ? 1024 : 4096;
  return {
    ...{ mono, left, right, seconds: frames / RATE, peak, first, tail, mean: total / frames },
    loudest: (loudest * WINDOW) / RATE,
    begins: (levels.findIndex((value) => value >= top / 10) * WINDOW) / RATE,
    over,
    centroid: centre((loudest * WINDOW) / RATE, 8192),
    strongest: (at.indexOf(Math.max(...at)) * RATE) / 8192,
    tonal: tonality(at),
    sweep: Math.log2(centre((over * 2) / 3, size) / centre(over / 6, size)),
    width: power ? Math.sqrt(apart / power) : 0,
  };
}

/**
 * How unlike two effects are, in the things one hears first: how long they
 * are, where in them they are loudest, how bright they are, which way
 * their brightness moves, and whether they are noise or tones. 1 means
 * clearly different in at least one: twice as long, the loudest point a
 * third of the length away, an octave brighter, a sweep an octave and a
 * half apart, or one noise where the other is a tone.
 * @param {Shape} a
 * @param {Shape} b
 * @returns {number}
 */
export function unlike(a, b) {
  return Math.max(
    Math.abs(Math.log2(a.over / b.over)),
    Math.abs(a.loudest / a.over - b.loudest / b.over) * 3,
    Math.abs(Math.log2(a.centroid / b.centroid)),
    Math.abs(a.sweep - b.sweep) / 1.5,
    Math.abs(a.tonal - b.tonal) * 2,
  );
}
