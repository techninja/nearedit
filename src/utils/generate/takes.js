/**
 * Takes — the results a generated clip keeps. Generation is not
 * reproducible from one machine to another, so the file is the truth: a
 * take names its file and remembers what it was made on, which is enough
 * to tell whether it is still what the clip's description asks for.
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § In the document.
 * @module utils/generate/takes
 */

import { isPlainObject } from '#utils/edl/jsonBag.js';
import { KEY_PATTERN, cleanBasis } from './key.js';
import { cleanId, cleanSeed, cleanWords } from './values.js';

/**
 * @typedef {Object} Take
 * @property {string} key - The key of the file: 20 hex digits
 * @property {string} file - The file, as the document names its media
 * @property {number} seed - The seed it was made with; 0 for speech
 * @property {string} backend - What made it: `standin`, `comfyui`, `ollama`, `command`, …
 * @property {boolean} standIn - A card that stands in until something is generated
 * @property {number} width - Pixels of the file; 0 for sound
 * @property {number} height
 * @property {number} duration - Seconds; 0 for a still
 * @property {string} basis - What it was made on (`basisText`): with the
 *   description it gives the key back
 * @property {string} [model] - What the credit names; only when known
 * @property {string} [license] - The model's licence; only when known
 */

/** Takes one clip may keep. */
export const MAX_TAKES = 50;
const MAX_FILE = 4000;

/** @param {unknown} value @param {number} max @returns {number} A number from 0 to `max` */
const within = (value, max) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0;

/**
 * Read one take — also the result of a finished `generate` job, which has
 * the same fields and some more.
 * @param {any} raw
 * @returns {Take|null} null without a key and a file
 */
export function cleanTake(raw) {
  if (!isPlainObject(raw) || typeof raw.key !== 'string' || !KEY_PATTERN.test(raw.key)) return null;
  const { file } = raw;
  if (typeof file !== 'string' || !file || file.length > MAX_FILE || file.includes('\0'))
    return null;
  /** @type {Take} */
  const take = {
    ...{ key: raw.key, file, seed: cleanSeed(raw.seed), backend: cleanId(raw.backend, 40) },
    ...{ standIn: raw.standIn === true },
    ...{ width: Math.round(within(raw.width, 1e5)), height: Math.round(within(raw.height, 1e5)) },
    ...{ duration: within(raw.duration, 86400), basis: cleanBasis(raw.basis) },
  };
  const model = cleanWords(raw.model, 200).replace(/\s+/g, ' ');
  const license = cleanWords(raw.license, 80).replace(/\s+/g, ' ');
  if (model) take.model = model;
  if (license) take.license = license;
  return take;
}

/**
 * Read the takes of a block: the usable ones, each key once (the first
 * wins), at most `MAX_TAKES`.
 * @param {unknown} raw
 * @returns {Take[]}
 */
export function cleanTakes(raw) {
  /** @type {Take[]} */
  const takes = [];
  const seen = new Set();
  for (const entry of Array.isArray(raw) ? raw : []) {
    const take = cleanTake(entry);
    if (!take || seen.has(take.key) || takes.length >= MAX_TAKES) continue;
    seen.add(take.key);
    takes.push(take);
  }
  return takes;
}

/**
 * @param {{ takes?: Take[], take?: number } | null | undefined} generate
 * @returns {Take|null} The take that plays; null when there is none yet
 */
export function playingTake(generate) {
  const takes = Array.isArray(generate?.takes) ? generate.takes : [];
  return takes[generate?.take ?? 0] || null;
}

/**
 * How long the source of a generated clip is: the playing take's length
 * when it has one — a video, narration. A still, and a card standing in,
 * have any length.
 * @param {{ generate?: any } | null | undefined} clip
 * @returns {number|undefined} Seconds; undefined when the source is unbounded
 */
export function takeDuration(clip) {
  const duration = isPlainObject(clip?.generate) ? playingTake(clip.generate)?.duration : 0;
  return duration > 0 ? duration : undefined;
}

/**
 * The takes of a block with one more, which then plays: a card replaces
 * the card that was there and never a result; a result removes the card
 * and is kept once, in its place. The oldest make room when a clip holds
 * `MAX_TAKES`.
 * @param {{ takes: Take[], take: number }} block
 * @param {Take} take
 * @returns {any} The block itself when the take changes nothing
 */
export function addTake(block, take) {
  const results = block.takes.filter((one) => !one.standIn);
  if (take.standIn) return results.length ? block : { ...block, takes: [take], take: 0 };
  const at = results.findIndex((one) => one.key === take.key);
  if (at >= 0)
    return { ...block, takes: results.map((one, i) => (i === at ? take : one)), take: at };
  const takes = [...results.slice(-(MAX_TAKES - 1)), take];
  return { ...block, takes, take: takes.length - 1 };
}
