/**
 * How each kind of generated clip finds what makes it: the generator for a
 * description, and what stands in until something is generated. Pictures
 * and videos are made by a preset on a generator and stood in for by the
 * card. A further kind — narration (docs/app-spec/SPEECH.md) — adds its
 * entry here: its engines behind the same `Backend` interface, and a
 * stand-in of its own.
 * @module api/generate/kinds
 */

import { BACKENDS } from './backends/index.js';
import { standinPreset } from './backends/standin.js';
import { chooseGenerator } from './choose.js';

/** @typedef {import('./choose.js').Candidate} Candidate */

/**
 * @typedef {Object} Maker
 * @property {(description: Record<string, any>) => Promise<Pick<Candidate, 'loaded'|'backend'>>} choose -
 *   The preset (or what takes its place) and the generator for a
 *   description; throws an `HttpError` that says why there is none
 * @property {(description: Record<string, any>) => Pick<Candidate, 'loaded'|'backend'>} standin -
 *   What makes its stand-in: always there, and quick
 */

/** @type {Maker} */
const pictured = {
  choose: chooseGenerator,
  standin: () => ({ loaded: standinPreset(), backend: BACKENDS.standin }),
};

/** @type {Record<string, Maker>} By kind */
export const MAKERS = { image: pictured, video: pictured };
