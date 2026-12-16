/**
 * A sound effect as a small picture for its tile: its shape — how it
 * swells, where it is loudest, how fast it dies — drawn from the engine's
 * own rendering of it. The rendering is made at a sixth of the usual
 * sample rate, which is plenty for an outline and takes a few milliseconds;
 * it is made once per song. Pure.
 * @module utils/musicUi/sfxSvg
 */

import { createRenderer } from '#utils/music/engine/renderer.js';

const WIDTH = 120;
const HEIGHT = 44;
/** Sample rate of the rendering the outline is read from. */
const RATE = 8000;
/** Quietest level drawn, decibels under the loudest: the outline is in decibels. */
const FLOOR = 36;

/** @type {WeakMap<object, string>} */
const drawn = new WeakMap();

/**
 * The level of a song, column by column.
 * @param {any} song
 * @returns {number[]} `WIDTH` levels, 0 … 1 — in decibels, the loudest at 1
 */
export function outline(song) {
  const renderer = createRenderer(song, { sampleRate: RATE });
  const samples = renderer.render();
  const per = Math.max(1, renderer.frames / WIDTH);
  const peaks = Array.from({ length: WIDTH }, (_, column) => {
    let peak = 0;
    const end = Math.min(renderer.frames, Math.ceil((column + 1) * per));
    for (let i = Math.floor(column * per); i < end; i++) {
      peak = Math.max(peak, Math.abs(samples[i * 2]), Math.abs(samples[i * 2 + 1]));
    }
    return peak;
  });
  const top = Math.max(...peaks, 1e-9);
  return peaks.map((peak) => Math.max(0, 1 + (20 * Math.log10(peak / top + 1e-9)) / FLOOR));
}

/**
 * @param {any} song - Normalised; the same object is drawn once
 * @returns {string} An `<svg>` element, drawn in `currentColor`
 */
export function sfxSvg(song) {
  if (drawn.has(song)) return drawn.get(song);
  const levels = outline(song);
  const middle = HEIGHT / 2;
  const y = (/** @type {number} */ level) => (Math.max(0.03, level) * (HEIGHT - 4)) / 2;
  const upper = levels.map((level, x) => `${x} ${(middle - y(level)).toFixed(1)}`);
  const lower = levels.map((level, x) => `${x} ${(middle + y(level)).toFixed(1)}`).reverse();
  const svg =
    `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" fill="currentColor" ` +
    `aria-hidden="true"><path d="M${[...upper, ...lower].join('L')}Z"/></svg>`;
  drawn.set(song, svg);
  return svg;
}
