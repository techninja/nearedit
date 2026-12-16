/**
 * The stand-in generator: it makes the card with the prompt, at once, and
 * is always there — so a generated clip is ordinary media from the first
 * moment, whatever is or is not connected.
 * Contract: docs/app-spec/GENERATE.md § Generators.
 * @module api/generate/backends/standin
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPreset } from '#utils/generate/index.js';
import { CARD_VERSION, drawCard } from './standinCard.js';

/** @typedef {import('./types.js').Backend} Backend */

/** What a card is asked for as: the timeline's shape, no larger than it needs to be. */
const { preset: CARD_PRESET } = readPreset({
  ...{ id: 'standin', name: 'Stand-in', kind: 'image', backend: 'command' },
  limits: { multiple: 2, maxSide: 1280 },
});

/**
 * @returns {import('../presets.js').Loaded} The preset a stand-in is planned with
 */
export function standinPreset() {
  return {
    ...{ preset: CARD_PRESET, workflow: null, revision: `card-${CARD_VERSION}` },
    ...{ origin: 'builtin', folder: '', problems: [] },
  };
}

/** @type {Backend} */
export const standin = {
  id: 'standin',
  name: 'Stand-in card',
  setting: '',
  async available() {
    const makes = ['image', 'video'];
    return { available: true, reason: '', detail: 'Drawn by NearEdit itself', makes };
  },
  async run(request, { dir }) {
    const { seed, preset } = request.description;
    const facts = [`seed ${seed}`, preset ? `preset ${preset}` : ''];
    const { width, height, kind, prompt } = request;
    const file = join(dir, 'card.png');
    writeFileSync(file, drawCard({ width, height, kind, words: prompt, facts }));
    return { file };
  },
};
