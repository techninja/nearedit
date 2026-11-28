/**
 * The credits of a timeline as text: plain, ready for a description box,
 * or Markdown with links — the file a render writes beside its video and
 * `nearedit credits` writes on its own.
 * Isomorphic and pure. Contract: docs/app-spec/STOCK.md § Where the credits go.
 * @module utils/stock/creditsText
 */

import { creditLine, escaped } from './creditLine.js';
import { credits } from './credits.js';

export const CREDIT_FORMATS = Object.freeze(['txt', 'md']);

/** Creative Commons asks that changes to a work are indicated. */
const CHANGED = 'Pictures may have been cropped, resized or moved over for this video.';

/**
 * The credits of a timeline as text: a heading, one line a source in the
 * order they first appear, and — when a Creative Commons work is among
 * them — a line that says the works may have been changed.
 * @param {any} edl - A document, or the list `credits(edl)` gave
 * @param {{ format?: string, heading?: string, range?: { start: number, end: number } | null }}
 *   [options] - `format`: `txt` (default) or `md`; `heading`: the first
 *   line (`Credits`; '' for none); `range`: only this part of the timeline
 * @returns {string} Ends with a line break; '' when nothing is owed
 */
export function creditsText(edl, options = {}) {
  const list = Array.isArray(edl) ? edl : credits(edl, { range: options.range });
  if (!list.length) return '';
  const md = options.format === 'md';
  const heading = options.heading ?? 'Credits';
  const lines = list.map((entry) => `${md ? '- ' : ''}${creditLine(entry, options)}`);
  const changed = list.some((entry) => /^cc-by/.test(entry.license || ''));
  const top = heading ? [md ? `## ${escaped(heading)}` : heading, ''] : [];
  const foot = changed ? ['', CHANGED] : [];
  return `${[...top, ...lines, ...foot].join('\n')}\n`;
}

/**
 * The name of the credits file that belongs to a video: `talk.mp4` →
 * `talk.credits.txt`.
 * @param {string} video - File name or path of the video
 * @param {string} format - `txt` or `md`
 * @returns {string}
 */
export function creditsName(video, format) {
  return `${video.replace(/\.[^./\\]+$/, '')}.credits.${format}`;
}
