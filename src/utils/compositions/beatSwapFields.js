/**
 * Beat-swap composition params schema — the complete `ActionField[]`.
 * Isomorphic, pure data.
 * @module utils/compositions/beatSwapFields
 */

import { range, select, toggle } from '#utils/director/fields.js';
import { BEAT_SWAP_EXTRA_FIELDS } from './beatSwapFieldsExtra.js';

/** @typedef {import('#utils/director/fields.js').ActionField} ActionField */

const g = (group, field, when) => ({ ...field, group, ...(when && { when }) });

/** @type {ActionField[]} */
export const BEAT_SWAP_FIELDS = [
  // Timing
  g(
    'Timing',
    select(
      'every',
      'Cut on',
      [
        ['1', 'Every beat'],
        ['2', 'Every 2nd beat'],
        ['4', 'Every bar (4 beats)'],
      ],
      '1',
      'How often to place a cut relative to the beat grid.',
    ),
  ),
  g(
    'Timing',
    range(
      'duration',
      'Total length',
      [0, 3600, 1],
      0,
      's',
      'Seconds of the audio to cover. 0 = full audio duration.',
    ),
  ),

  // Pool order
  g(
    'Pool',
    select(
      'order',
      'Clip order',
      [
        ['sequence', 'In order'],
        ['ping-pong', 'Back and forth'],
        ['random', 'Random'],
      ],
      'sequence',
      'How pool clips cycle as cuts are placed.',
    ),
  ),
  g(
    'Pool',
    range(
      'seed',
      'Random seed',
      [0, 9999, 1],
      0,
      '',
      'Seed for random order — same seed always gives the same sequence.',
    ),
    { order: 'random' },
  ),
  g('Pool', toggle('loop', 'Loop pool', true, 'Repeat the pool when it runs out of clips.')),
  g(
    'Pool',
    select(
      'playMode',
      'Playback position',
      [
        ['continue', 'Continue'],
        ['restart', 'Restart'],
        ['random', 'Random start'],
      ],
      'continue',
      'Continue: resume where the clip left off. Restart: always play from the beginning. Random: jump to a random valid position each time.',
    ),
  ),

  // Transitions
  g(
    'Transitions',
    select(
      'transition',
      'Cut type',
      [
        ['cut', 'Hard cut'],
        ['dissolve', 'Dissolve'],
        ['flash', 'Flash to white'],
        ['dip', 'Dip to black'],
      ],
      'cut',
      'How each clip transitions to the next.',
    ),
  ),
  g(
    'Transitions',
    range(
      'transitionDuration',
      'Transition length',
      [0.02, 1, 0.02],
      0.06,
      's',
      'Duration of dissolve, flash or dip.',
    ),
    { transition: ['dissolve', 'flash', 'dip'] },
  ),

  ...BEAT_SWAP_EXTRA_FIELDS,
];
