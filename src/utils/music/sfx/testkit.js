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
 * @property {number} strikes - Times its level jumps 9 dB within 10 ms
 * @property {number} centroid - Hz its energy is centred on, where it is loudest
 * @property {number} width - How unlike its two channels are, 0 (mono) … 1
 */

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
  let strikes = 0;
  for (let i = 2; i < levels.length; i++) {
    const before = Math.max(levels[i - 2], top / 300);
    if (levels[i] > before * 2.8 && levels[i] > top / 10) {
      strikes++;
      i += 6;
    }
  }
  const size = 8192;
  const from = Math.max(0, Math.min(frames - size, loudest * WINDOW - size / 2)) / RATE;
  return {
    ...{ mono, left, right, seconds: frames / RATE, peak, first, tail, mean: total / frames },
    loudest: (loudest * WINDOW) / RATE,
    begins: (levels.findIndex((value) => value >= top / 10) * WINDOW) / RATE,
    over: ((last + 1) * WINDOW) / RATE,
    strikes: strikes + (levels[0] > top / 10 || levels[1] > top / 10 ? 1 : 0),
    centroid: centroid(spectrum(mono, from, size)),
    width: power ? Math.sqrt(apart / power) : 0,
  };
}
