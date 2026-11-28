/**
 * The shape filter of a picture search: any shape, wide, tall or square —
 * starting on the shape of the timeline the pictures are for, so a
 * vertical video is offered upright pictures before anybody asks.
 * Pure and isomorphic.
 * @module utils/stockUi/shape
 */

import { parseResolution } from '#utils/edl/factory.js';

/** @typedef {''|'wide'|'tall'|'square'} Shape - '' is any shape */

/** The choices, in the order they are offered. */
export const SHAPES = Object.freeze([
  { id: '', label: 'Any shape' },
  { id: 'wide', label: 'Wide' },
  { id: 'tall', label: 'Tall' },
  { id: 'square', label: 'Square' },
]);

/**
 * The shape of a frame, by the measure the providers' results are sorted
 * with (`shapeOf` on the server): wider than 1.15 to 1 is wide, narrower
 * than 0.87 to 1 tall.
 * @param {number} width
 * @param {number} height
 * @returns {Shape} '' when a side is not known
 */
export function shapeOf(width, height) {
  if (!(width > 0 && height > 0)) return '';
  const ratio = width / height;
  return ratio > 1.15 ? 'wide' : ratio < 0.87 ? 'tall' : 'square';
}

/**
 * The shape of a timeline.
 * @param {string|undefined} resolution - A document's `resolution`, `1920x1080`
 * @returns {Shape} `wide` when it cannot be read
 */
export function timelineShape(resolution) {
  const { width, height } = parseResolution(resolution || '');
  return shapeOf(width, height) || 'wide';
}

/**
 * The shape a search asks for: what a person chose, or — until they
 * choose — the timeline's own.
 * @param {string|null|undefined} chosen - A shape id, '' for any; null or
 *   `auto` while nothing was chosen
 * @param {string|undefined} resolution
 * @returns {Shape}
 */
export function searchShape(chosen, resolution) {
  const known = SHAPES.some((shape) => shape.id === chosen);
  return known ? /** @type {Shape} */ (chosen) : timelineShape(resolution);
}

/**
 * The choices as a list labels them: the timeline's own shape says so.
 * @param {string|undefined} resolution
 * @returns {{ id: string, label: string }[]}
 */
export function shapeChoices(resolution) {
  const own = timelineShape(resolution);
  return SHAPES.map(({ id, label }) => ({
    id,
    label: id === own ? `${label} — like the timeline` : label,
  }));
}
