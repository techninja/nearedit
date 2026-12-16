/**
 * Keyboard use of the results grid: which tile the arrow keys, Home and
 * End lead to. The grid wraps as wide as its panel, so "down" depends on
 * how many tiles a row holds right now. Pure and isomorphic.
 * @module utils/stockUi/gridKeys
 */

/**
 * The tile a key moves to.
 * @param {number} index - The tile the keyboard is on; -1 when on none
 * @param {string} key - `KeyboardEvent.key`
 * @param {number} count - Tiles in the grid
 * @param {number} columns - Tiles a row holds
 * @returns {number} The tile to go to; the same index when the key does not
 *   move it (or would leave the grid); -1 for an empty grid
 */
export function stepIndex(index, key, count, columns) {
  if (count < 1) return -1;
  const across = Math.max(1, Math.round(columns) || 1);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  const steps = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: across, ArrowUp: -across };
  if (!(key in steps)) return index;
  if (index < 0) return 0;
  const to = index + steps[key];
  if (to < 0) return index;
  if (to < count) return to;
  // Down from above a short last row lands on the last tile rather than nowhere.
  const lastRow = Math.floor((count - 1) / across);
  return key === 'ArrowDown' && Math.floor(index / across) < lastRow ? count - 1 : index;
}

/**
 * How many tiles the first row of a grid holds, from where they lie.
 * @param {{ top: number }[]} boxes - The tiles' boxes, in order
 * @returns {number} At least 1
 */
export function columnsOf(boxes) {
  if (!boxes.length) return 1;
  const first = boxes.findIndex((box) => Math.abs(box.top - boxes[0].top) > 1);
  return first < 0 ? boxes.length : first;
}
