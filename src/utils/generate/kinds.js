/**
 * The kinds of generated clip and what each is described by. A kind is
 * data: the fields of its description in the order they are stored, the
 * type of track its clips go on, and what a take of it is. `image` and
 * `video` are described by a prompt; `speech` (docs/app-spec/SPEECH.md) by
 * a text and a voice. Isomorphic and pure.
 * Contract: docs/app-spec/GENERATE.md § In the document.
 * @module utils/generate/kinds
 */

/**
 * One field of a description.
 * @typedef {Object} FieldSpec
 * @property {string} name
 * @property {'text'|'id'|'number'|'seed'|'bag'|'path'} type
 * @property {number} [max] - text, id, path: characters; number: largest
 * @property {number} [min] - number: smallest
 * @property {number} [default] - number
 */

/**
 * @typedef {Object} KindSpec
 * @property {'video'|'audio'} track - The type of track its clips go on
 * @property {'image'|'video'|'audio'} media - What a finished take is
 * @property {string} label - "picture", for messages
 * @property {string} words - The field a person writes: `prompt` or `text`
 * @property {readonly FieldSpec[]} fields - Its description, in stored order
 */

/** Largest seed: every generator takes an unsigned 32-bit number. */
export const MAX_SEED = 4294967295;
/** Longest prompt and longest path kept, characters. */
export const MAX_PROMPT = 4000;
const MAX_PATH = 4000;

/** @type {readonly FieldSpec[]} What a picture or a video is made from. */
const PICTURE = Object.freeze([
  { name: 'prompt', type: 'text', max: MAX_PROMPT },
  { name: 'negative', type: 'text', max: MAX_PROMPT },
  { name: 'preset', type: 'id', max: 64 },
  { name: 'settings', type: 'bag' },
  { name: 'seed', type: 'seed' },
  { name: 'start', type: 'path', max: MAX_PATH },
]);

/** @type {readonly FieldSpec[]} What narration is made from (SPEECH.md). */
const SPOKEN = Object.freeze([
  { name: 'text', type: 'text', max: 20000 },
  { name: 'voice', type: 'id', max: 80 },
  { name: 'speed', type: 'number', min: 0.5, max: 2, default: 1 },
  { name: 'engine', type: 'id', max: 40 },
]);

/** @type {Readonly<Record<string, KindSpec>>} */
export const KINDS = Object.freeze({
  image: { track: 'video', media: 'image', label: 'picture', words: 'prompt', fields: PICTURE },
  video: { track: 'video', media: 'video', label: 'video', words: 'prompt', fields: PICTURE },
  speech: { track: 'audio', media: 'audio', label: 'speech', words: 'text', fields: SPOKEN },
});

/** The kinds a `generate` block may name. */
export const GENERATE_KINDS = Object.freeze(Object.keys(KINDS));

/**
 * @param {unknown} kind
 * @returns {KindSpec|null} null for anything that is not a kind
 */
export function kindOf(kind) {
  return typeof kind === 'string' && Object.hasOwn(KINDS, kind) ? KINDS[kind] : null;
}

/**
 * A seed nobody chose: a new clip, or "another one". Not pure — it is the
 * one place a generated clip takes a random number.
 * @returns {number} A whole number from 1 to `MAX_SEED`
 */
export function newSeed() {
  return 1 + Math.floor(Math.random() * MAX_SEED);
}
