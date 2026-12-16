/**
 * Beat-swap stutter, motion and tail fields.
 * @module utils/compositions/beatSwapFieldsExtra
 */

import { range, select, toggle } from '#utils/director/fields.js';

const g = (group, field, when) => ({ ...field, group, ...(when && { when }) });

/** @type {import('#utils/director/fields.js').ActionField[]} */
export const BEAT_SWAP_EXTRA_FIELDS = [
  // Stutter
  g(
    'Stutter',
    range(
      'stutterBeats',
      'Stutter every N beats',
      [0, 16, 1],
      0,
      '',
      '0 = off. Every N beats the current clip repeats for a burst of rapid cuts.',
    ),
  ),
  g(
    'Stutter',
    select(
      'stutterCount',
      'Stutter cuts',
      [
        ['2', '2 cuts'],
        ['4', '4 cuts'],
        ['8', '8 cuts'],
      ],
      '4',
      'How many rapid cuts in each stutter burst.',
    ),
    { stutterBeats: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] },
  ),

  // Motion
  g(
    'Motion',
    toggle(
      'shake',
      'Cut shake',
      false,
      'Add a small random transform offset on each cut for an energetic feel.',
    ),
  ),
  g(
    'Motion',
    range(
      'shakeAmount',
      'Shake amount',
      [1, 80, 1],
      12,
      'px',
      'Maximum pixel offset applied on each cut.',
    ),
    { shake: true },
  ),

  // Tail
  g(
    'Tail',
    toggle(
      'holdLast',
      'Hold last clip',
      false,
      'The final clip extends to fill any remaining time rather than looping.',
    ),
  ),
];
