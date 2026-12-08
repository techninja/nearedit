/**
 * What changed since a take was made, in words: a clip that is out of
 * date says which parts of its description are no longer what its playing
 * take was made from — "the prompt and the seed changed". Pure and isomorphic.
 * @module utils/generateUi/changed
 */

import { sameJson } from '#utils/edl/jsonBag.js';
import { describe } from '#utils/generate/index.js';

/** What each field of a description is called. */
const NAMES = Object.freeze({
  ...{ kind: 'what it is', prompt: 'the prompt', negative: 'what to avoid' },
  ...{ preset: 'the preset', seed: 'the seed', start: 'the start picture' },
  ...{ text: 'the text', voice: 'the voice', speed: 'the speed', engine: 'the engine' },
});

/**
 * The parts of a description that differ from what a take was made from.
 * @param {any} now - The clip's block, or a description
 * @param {any} then - What the take was made from (`request` of `GET /generate/meta`)
 * @param {Record<string, string>} [labels] - What the preset's knobs are called, by name
 * @returns {string[]} In the order of the description; settings by their knob's label
 */
export function whatChanged(now, then, labels = {}) {
  const [a, b] = [describe(now), describe(then)];
  if (a.kind !== b.kind) return [NAMES.kind];
  /** @type {string[]} */
  const changed = [];
  for (const [name, value] of Object.entries(a)) {
    if (name === 'kind' || sameJson(value, b[name])) continue;
    if (name !== 'settings') {
      changed.push(NAMES[name] || name);
      continue;
    }
    const names = new Set([...Object.keys(value), ...Object.keys(b.settings || {})]);
    for (const knob of names)
      if (!sameJson(value[knob], b.settings?.[knob])) changed.push(labels[knob] || knob);
  }
  return changed;
}

/**
 * @param {string[]} parts - As `whatChanged` lists them
 * @returns {string} "the prompt changed", "the prompt and the seed changed";
 *   '' for an empty list
 */
export function changedText(parts) {
  if (!parts.length) return '';
  const last = parts[parts.length - 1];
  const listed = parts.length === 1 ? last : `${parts.slice(0, -1).join(', ')} and ${last}`;
  return `${listed} changed`;
}
