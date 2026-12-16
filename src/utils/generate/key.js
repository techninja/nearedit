/**
 * The identity of a generated file: a key made from everything that decides
 * what is in it — the description (prompt, negative prompt, preset,
 * settings, seed, start picture) and the basis it is made on (which
 * generator, the preset's revision, the size, the length and frame rate,
 * the start picture as it is now) — and from nothing else. The same
 * description on the same basis never runs twice. Isomorphic and pure.
 * Contract: docs/app-spec/GENERATE.md § In the document, "Key".
 * @module utils/generate/key
 */

import { KEY_LENGTH, canonicalJson } from '#utils/web/key.js';
import { sha256 } from '#utils/web/sha256.js';

export { KEY_LENGTH, KEY_PATTERN } from '#utils/web/key.js';

/**
 * Version of the making of generated files. Raise it when the same request
 * is turned into another file (another way of filling a workflow, another
 * card): every existing take then counts as made from something else.
 */
export const GENERATE_VERSION = 1;

/** Longest basis kept, characters. */
export const MAX_BASIS = 200;
/** What a basis is written in: printable ASCII without blanks. */
const BASIS = /^[\x21-\x7e]*$/;

/**
 * @typedef {Object} Basis - What a file is made on, besides its description
 * @property {string} backend - `standin`, `comfyui`, `ollama`, `command`, …
 * @property {string} revision - What the generator runs: a preset's
 *   revision, a model's name, the digest of a command line
 * @property {number} width - Pixels asked for; 0 for sound
 * @property {number} height
 * @property {number} frames - 0 for a still
 * @property {number} fps - 0 for a still
 * @property {string} start - The start picture as it is now: `<bytes>-<mtime>`; '' without one
 */

/** @param {unknown} value @returns {string} A part of a basis: no blanks, no separators */
const part = (value) =>
  String(value ?? '')
    .replace(/[^\x21-\x7e]|\|/g, '_')
    .slice(0, 80);

/** @param {unknown} value @returns {number} A whole number, 0 when it is not one */
const whole = (value) => (Number.isFinite(value) ? Math.max(0, Math.round(Number(value))) : 0);

/**
 * A basis as one line of text — what a take remembers and a key is made
 * from: `comfyui|3f9a…|1280x720|81f@16|20481-1764312345678`.
 * @param {Partial<Basis>} basis
 * @returns {string}
 */
export function basisText(basis) {
  const rate = Number.isFinite(basis.fps) ? Number(Number(basis.fps).toFixed(3)) : 0;
  const size = `${whole(basis.width)}x${whole(basis.height)}`;
  const length = `${whole(basis.frames)}f@${Math.max(0, rate)}`;
  return [part(basis.backend), part(basis.revision), size, length, part(basis.start)].join('|');
}

/**
 * @param {unknown} value
 * @returns {string} The basis as it was written; '' when it is not one
 */
export function cleanBasis(value) {
  return typeof value === 'string' && value.length <= MAX_BASIS && BASIS.test(value) ? value : '';
}

/**
 * The key of the file a description makes on a basis.
 * @param {Record<string, any>} description - `describe(generate)`: the kind
 *   and the fields of that kind
 * @param {string} [basis] - `basisText(...)`
 * @param {number|string} [version] - For tests
 * @returns {string} 20 lowercase hex digits: the start of the SHA-256 of
 *   `version \n basis \n canonical JSON of the description`
 */
export function generateKey(description, basis = '', version = GENERATE_VERSION) {
  return sha256(`${version}\n${basis}\n${canonicalJson(description)}`).slice(0, KEY_LENGTH);
}
