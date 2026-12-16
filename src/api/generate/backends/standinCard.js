/**
 * The stand-in card: a picture that says what a generated clip will show —
 * its prompt — until something is generated. Drawn with the server canvas
 * and the bundled fonts, for any shape of timeline. Node only.
 * Contract: docs/app-spec/GENERATE.md § In the document, "A stand-in".
 * @module api/generate/backends/standinCard
 */

import { createCanvas } from '@napi-rs/canvas';
import { fontString } from '#utils/compose/fonts.js';
import { wrapLine } from '#utils/compose/text/wrap.js';
import { registerFonts } from '../../compose/fonts.js';

/** Raise it when the same request is drawn as another card: it is part of every card's key. */
export const CARD_VERSION = 1;

const INK = '#f2f4f8';
const MUTED = '#9aa6b8';
const ACCENT = '#8fb4ff';
const HEADINGS = Object.freeze({ image: 'GENERATED PICTURE', video: 'GENERATED VIDEO' });

/**
 * Break words into lines of a size that fits a box: the largest size at
 * which every line fits; at the smallest, what is left over is cut with an
 * ellipsis.
 * @param {any} ctx
 * @param {string} words
 * @param {{ width: number, height: number, sizes: number[] }} box - Sizes, largest first
 * @returns {{ lines: string[], size: number }}
 */
function fitWords(ctx, words, { width, height, sizes }) {
  for (const size of sizes) {
    ctx.font = fontString({ fontFamily: 'Inter', fontSize: size, bold: true });
    const measure = (/** @type {string} */ text) => ctx.measureText(text).width;
    const lines = words.split('\n').flatMap((line) => wrapLine(line.trim(), width, measure));
    const room = Math.max(1, Math.floor(height / (size * 1.25)));
    if (lines.length <= room) return { lines, size };
    if (size !== sizes[sizes.length - 1]) continue;
    const kept = lines.slice(0, room);
    let last = `${kept[room - 1]}…`;
    while (measure(last) > width && last.length > 2) last = `${last.slice(0, -2)}…`;
    return { lines: [...kept.slice(0, -1), last], size };
  }
  return { lines: [], size: sizes[0] };
}

/**
 * Draw a card.
 * @param {Object} card
 * @param {number} card.width - Pixels
 * @param {number} card.height
 * @param {string} card.kind - `image` or `video`
 * @param {string} card.words - The prompt
 * @param {string[]} [card.facts] - Short facts for the foot: seed, preset
 * @returns {Buffer} A PNG
 */
export function drawCard({ width, height, kind, words, facts = [] }) {
  registerFonts();
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const u = Math.min(width, height) / 100;
  const margin = 7 * u;
  const wash = ctx.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, '#1d2533');
  wash.addColorStop(1, '#0f131a');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
  // A dashed frame: this is a place held, not a picture.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = Math.max(1, 0.35 * u);
  ctx.setLineDash([2.4 * u, 1.6 * u]);
  ctx.beginPath();
  ctx.roundRect(3 * u, 3 * u, width - 6 * u, height - 6 * u, 2.5 * u);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = ACCENT;
  ctx.font = fontString({ fontFamily: 'JetBrains Mono', fontSize: 3 * u, bold: true });
  const heading = HEADINGS[/** @type {keyof typeof HEADINGS} */ (kind)] || HEADINGS.image;
  ctx.fillText(heading, margin, margin + 3 * u);
  ctx.fillStyle = MUTED;
  ctx.font = fontString({ fontFamily: 'Inter', fontSize: 2.8 * u });
  ctx.fillText('Stand-in — not generated yet', margin, margin + 7.4 * u);
  const foot = facts.filter(Boolean).join('  ·  ');
  ctx.font = fontString({ fontFamily: 'JetBrains Mono', fontSize: 2.4 * u });
  if (foot) ctx.fillText(foot, margin, height - margin);

  const top = margin + 12 * u;
  const box = { width: width - 2 * margin, height: height - margin - 6 * u - top };
  const sizes = [8, 6.6, 5.4, 4.4, 3.6].map((size) => size * u);
  const { lines, size } = fitWords(ctx, words || 'No prompt yet', { ...box, sizes });
  ctx.fillStyle = INK;
  ctx.font = fontString({ fontFamily: 'Inter', fontSize: size, bold: true });
  const leading = size * 1.25;
  const first = top + (box.height - lines.length * leading) / 2 + size;
  lines.forEach((line, i) => ctx.fillText(line, margin, first + i * leading));
  return canvas.toBuffer('image/png');
}
