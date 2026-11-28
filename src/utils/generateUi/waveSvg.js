/**
 * The waveform of a narration take as a small picture: one bar a column,
 * drawn as SVG in the colour of the text around it. Pure and isomorphic.
 * @module utils/generateUi/waveSvg
 */

import { waveColumns } from '#utils/timeline/peaks.js';

/** Bars across a take's tile. */
export const WAVE_BARS = 40;
const [WIDTH, HEIGHT] = [80, 24];

/**
 * @param {import('#utils/timeline/peaks.js').Wave|null|undefined} wave - null:
 *   not loaded yet, or silence
 * @param {number} duration - Of the sound, seconds
 * @returns {string} SVG markup; a flat line while there is nothing to show
 */
export function waveSvg(wave, duration) {
  const step = WIDTH / WAVE_BARS;
  const columns =
    wave && duration > 0 ? waveColumns(wave, 0, duration / WAVE_BARS, WAVE_BARS) : [];
  const bars = [...columns]
    .map((level, i) => {
      const tall = Math.max(1, Math.min(1, level) * (HEIGHT - 2));
      const [x, y] = [(i * step + 0.5).toFixed(1), ((HEIGHT - tall) / 2).toFixed(1)];
      return `<rect x="${x}" y="${y}" width="${(step - 1).toFixed(1)}" height="${tall.toFixed(1)}" rx="0.5"/>`;
    })
    .join('');
  const flat = `<rect x="0" y="${HEIGHT / 2 - 0.5}" width="${WIDTH}" height="1"/>`;
  return `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">${bars || flat}</svg>`;
}
