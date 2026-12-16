/**
 * The `generate` block of a clip: a description (what to make), the takes
 * that were made, and which of them plays. Read from whatever a document
 * holds, and checked. Isomorphic and pure.
 * Contract: docs/app-spec/GENERATE.md § In the document.
 * @module utils/generate/block
 */

import { isPlainObject, sameJson } from '#utils/edl/jsonBag.js';
import { firstDifference } from '#utils/music/field.js';
import { generateKey } from './key.js';
import { GENERATE_KINDS, KINDS, kindOf } from './kinds.js';
import { cleanTakes } from './takes.js';
import { cleanField } from './values.js';

/** @typedef {import('./types.js').GenerateBlock} GenerateBlock */
/** @typedef {(path: string, message: string) => void} Report */

/**
 * The description of a block: its kind and the fields of that kind, each
 * read as its type asks — the part of a block a person writes, and the
 * part a key is made from.
 * @param {any} raw - A block, or anything that names the fields
 * @returns {Record<string, any>} `{ kind, prompt, negative, preset, settings,
 *   seed, start }` for a picture or a video; `{ kind, text, voice, speed,
 *   engine }` for speech. A missing or unknown kind is `image`
 */
export function describe(raw) {
  const from = isPlainObject(raw) ? raw : {};
  const kind = kindOf(from.kind) ? from.kind : 'image';
  /** @type {Record<string, any>} */
  const description = { kind };
  for (const field of KINDS[kind].fields) {
    description[field.name] = cleanField(
      field,
      Object.hasOwn(from, field.name) ? from[field.name] : undefined,
    );
  }
  return description;
}

/**
 * Read a `generate` block: the description, the usable takes, the index of
 * the one that plays, and the description's key — made on the basis of the
 * playing take, so it equals that take's key exactly while the take is
 * what the description asks for.
 * @param {any} raw - Whatever a document holds
 * @returns {GenerateBlock|null} null for anything that is not an object;
 *   the stored block itself when it is already clean
 */
export function cleanGenerate(raw) {
  if (!isPlainObject(raw)) return null;
  const description = describe(raw);
  const takes = cleanTakes(raw.takes);
  const index = Number.isInteger(raw.take) ? raw.take : 0;
  const take = takes.length ? Math.min(takes.length - 1, Math.max(0, index)) : 0;
  const key = takes.length ? generateKey(description, takes[take].basis) : '';
  const block = /** @type {GenerateBlock} */ ({ ...description, key, takes, take });
  const same = Object.keys(raw).length === Object.keys(block).length && sameJson(raw, block);
  return same ? raw : block;
}

/**
 * Check a clip's `generate` field for a document validator: absent, or
 * exactly what `cleanGenerate` writes.
 * @param {any} generate
 * @param {string} path - `tracks[0].clips[2].generate`
 * @param {Report} report
 */
export function checkGenerate(generate, path, report) {
  if (generate === undefined) return;
  if (!isPlainObject(generate)) return report(path, 'must be an object');
  if (!GENERATE_KINDS.includes(generate.kind))
    return report(`${path}.kind`, `must be one of: ${GENERATE_KINDS.join(', ')}`);
  const clean = cleanGenerate(generate);
  if (clean === generate) return;
  const at = firstDifference(clean, generate, path) ?? path;
  report(at, 'is not what a normalised generate block holds (see cleanGenerate)');
}

/**
 * @param {{ generate?: any } | null | undefined} clip
 * @returns {boolean} True for a clip that is described instead of filmed
 */
export function isGeneratedClip(clip) {
  return isPlainObject(clip?.generate) && GENERATE_KINDS.includes(clip.generate.kind);
}

/**
 * What the job that generates a description is called — the same for the
 * server, which names the job, and for an editor that looks for the job of
 * a clip after a reload: `Generate picture: a foggy pine forest (seed 7)`.
 * @param {any} generate - A block or a description
 * @returns {string}
 */
export function generateJobLabel(generate) {
  const description = describe(generate);
  const kind = KINDS[description.kind];
  const words = String(description[kind.words]).split('\n')[0].slice(0, 40).trim();
  const seed = Object.hasOwn(description, 'seed') ? ` (seed ${description.seed})` : '';
  return `Generate ${kind.label}: ${words}${seed}`;
}
