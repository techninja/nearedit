/**
 * Beat-swap composition params schema. A single `ActionField[]` that drives
 * the Edit tab `<param-form>`, server-side param validation, and default
 * values. Isomorphic, pure data.
 *
 * Params live on the composition entry in `project.json` as `params: {}`.
 * The rebuild action reads them and writes the Cuts track of the composition
 * EDL. The Pool and Audio tracks are never touched by the rebuild.
 * @module utils/compositions/beatSwap
 */

import { range, select, toggle } from '#utils/director/fields.js';

/** @typedef {import('#utils/director/fields.js').ActionField} ActionField */

/** @type {ActionField[]} */
export const BEAT_SWAP_FIELDS = [
  // ── Timing ──────────────────────────────────────────────────────────────
  { ...select('every', 'Cut on', [['1', 'Every beat'], ['2', 'Every 2nd beat'], ['4', 'Every bar (4 beats)']], '1', 'How often to place a cut relative to the beat grid.'), group: 'Timing' },
  { ...range('duration', 'Total length', [0, 3600, 1], 0, 's', 'Seconds of the audio to cover. 0 = full audio duration.'), group: 'Timing' },

  // ── Pool order ───────────────────────────────────────────────────────────
  { ...select('order', 'Clip order', [['sequence', 'In order'], ['ping-pong', 'Back and forth'], ['random', 'Random']], 'sequence', 'How pool clips cycle as cuts are placed.'), group: 'Pool' },
  { ...range('seed', 'Random seed', [0, 9999, 1], 0, '', 'Seed for random order — same seed always gives the same sequence.'), group: 'Pool', when: { order: 'random' } },
  { ...toggle('loop', 'Loop pool', true, 'Repeat the pool when it runs out of clips.'), group: 'Pool' },

  // ── Transitions ──────────────────────────────────────────────────────────
  { ...select('transition', 'Cut type', [['cut', 'Hard cut'], ['dissolve', 'Dissolve'], ['flash', 'Flash to white'], ['dip', 'Dip to black']], 'cut', 'How each clip transitions to the next.'), group: 'Transitions' },
  { ...range('transitionDuration', 'Transition length', [0.02, 1, 0.02], 0.06, 's', 'Duration of dissolve, flash or dip.'), group: 'Transitions', when: { transition: ['dissolve', 'flash', 'dip'] } },

  // ── Stutter ──────────────────────────────────────────────────────────────
  { ...range('stutterBeats', 'Stutter every N beats', [0, 16, 1], 0, '', '0 = off. Every N beats the current clip repeats for a burst of rapid cuts.'), group: 'Stutter' },
  { ...select('stutterCount', 'Stutter cuts', [['2', '2 cuts'], ['4', '4 cuts'], ['8', '8 cuts']], '4', 'How many rapid cuts in each stutter burst.'), group: 'Stutter', when: { stutterBeats: [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16] } },

  // ── Motion ───────────────────────────────────────────────────────────────
  { ...toggle('shake', 'Cut shake', false, 'Add a small random transform offset on each cut for an energetic feel.'), group: 'Motion' },
  { ...range('shakeAmount', 'Shake amount', [1, 80, 1], 12, 'px', 'Maximum pixel offset applied on each cut.'), group: 'Motion', when: { shake: true } },

  // ── Tail ─────────────────────────────────────────────────────────────────
  { ...toggle('holdLast', 'Hold last clip', false, 'The final clip extends to fill any remaining time rather than looping.'), group: 'Tail' },
];

/**
 * The default params object — every key at its default value.
 * @type {Record<string, string|number|boolean>}
 */
export const BEAT_SWAP_DEFAULTS = Object.fromEntries(
  BEAT_SWAP_FIELDS.map((f) => [f.key, f.default]),
);

/**
 * Merge stored params with defaults, dropping unknown keys.
 * @param {Record<string, any>} [stored]
 * @returns {Record<string, string|number|boolean>}
 */
export function resolveBeatSwapParams(stored) {
  const out = { ...BEAT_SWAP_DEFAULTS };
  if (!stored || typeof stored !== 'object') return out;
  for (const field of BEAT_SWAP_FIELDS) {
    if (Object.hasOwn(stored, field.key)) out[field.key] = stored[field.key];
  }
  return out;
}

/**
 * Validate stored params against the schema. Returns a map of
 * `key → error string` for every field that fails; empty = valid.
 * @param {Record<string, any>} [params]
 * @returns {Record<string, string>}
 */
export function validateBeatSwapParams(params) {
  const resolved = resolveBeatSwapParams(params);
  /** @type {Record<string, string>} */
  const errors = {};
  for (const field of BEAT_SWAP_FIELDS) {
    const v = resolved[field.key];
    if (field.type === 'range') {
      if (!Number.isFinite(Number(v))) { errors[field.key] = 'must be a number'; continue; }
      const n = Number(v);
      if (field.min !== undefined && n < field.min) errors[field.key] = `minimum ${field.min}`;
      else if (field.max !== undefined && n > field.max) errors[field.key] = `maximum ${field.max}`;
    } else if (field.type === 'select') {
      const valid = field.options.map((o) => o.value);
      if (!valid.includes(String(v))) errors[field.key] = `must be one of: ${valid.join(', ')}`;
    } else if (field.type === 'toggle') {
      if (typeof v !== 'boolean') errors[field.key] = 'must be true or false';
    }
  }
  return errors;
}
