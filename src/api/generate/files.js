/**
 * Generated files on disk: `<folder>/.nearedit/generate/<key>.<ext>` with
 * its description `<key>.json` beside it — what it was made from. A pair
 * that exists is the take of its key. Reading and writing the pair only:
 * nothing here starts a generator. Contract: GENERATE.md § Server, "Files".
 * @module api/generate/files
 */

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { KEY_PATTERN, takeIsFor } from '#utils/generate/index.js';
import { readJson, writeJsonAtomic } from '../lib/registry.js';

/** @typedef {import('#utils/generate/types.js').Made} Made */

/** Version of the description this code writes and reads. */
export const META_VERSION = 1;

/** What a generated file may be, by what it holds. */
export const EXTENSIONS = Object.freeze({
  image: ['png', 'jpg', 'jpeg', 'webp'],
  video: ['mp4', 'webm', 'mov', 'mkv', 'gif'],
  audio: ['wav', 'mp3', 'flac', 'ogg', 'm4a'],
});
const ALL = Object.values(EXTENSIONS).flat();
/** The scalar fields of a result, as the description keeps them. */
const FIELDS = /** @type {const} */ ([
  ...['kind', 'width', 'height', 'duration', 'seed', 'backend', 'preset'],
  ...['standIn', 'basis', 'model', 'license', 'note'],
]);

/**
 * @param {string} folder - A project folder, or the folder of a document
 * @returns {string} Where its generated files live
 */
export const generateDir = (folder) => join(folder, '.nearedit', 'generate');

/**
 * @param {string} folder
 * @param {string} key
 * @returns {string} The path of a key's description
 * @throws {Error} For something that is not a key (it would be a path)
 */
export function metaPath(folder, key) {
  if (!KEY_PATTERN.test(key)) throw new Error(`Not a key of a generated file: ${key}`);
  return join(generateDir(folder), `${key}.json`);
}

/**
 * The description of a key's file, when the pair is complete.
 * @param {string} folder
 * @param {string} key
 * @returns {Record<string, any>|null}
 */
export function readMeta(folder, key) {
  /** @type {any} */
  const meta = readJson(metaPath(folder, key), null);
  const whole = meta?.key === key && meta.version === META_VERSION && typeof meta.file === 'string';
  if (!whole || !ALL.some((ext) => meta.file === `${key}.${ext}`)) return null;
  return existsSync(join(generateDir(folder), meta.file)) ? meta : null;
}

/**
 * The take of a key that is already there — made earlier, by a job, by
 * another clip, from the command line.
 * @param {string} folder
 * @param {string} key
 * @returns {Made|null} With `cached: true`; null when it is not there
 */
export function readMade(folder, key) {
  const meta = readMeta(folder, key);
  if (!meta) return null;
  /** @type {Record<string, any>} */
  const made = { file: join(generateDir(folder), meta.file), key };
  for (const name of FIELDS) made[name] = meta[name];
  return /** @type {Made} */ ({ ...made, cached: true, clipId: '' });
}

/**
 * Write the description of a file that was just moved into place.
 * @param {string} folder
 * @param {Made} made
 * @param {import('#utils/generate/types.js').GenerateRequest} request - What it was made from
 */
export function writeMeta(folder, made, request) {
  /** @type {Record<string, any>} */
  const meta = { version: META_VERSION, key: made.key, file: `${made.key}.${extOf(made.file)}` };
  for (const name of FIELDS) meta[name] = made[name];
  const { description, width, height, frames, fps, knobs } = request;
  meta.madeAt = new Date().toISOString();
  meta.request = { ...description, width, height, frames, fps, knobs };
  writeJsonAtomic(metaPath(folder, made.key), meta);
}

/**
 * @param {string} file
 * @returns {string} Its extension, lower case, without the dot
 */
export function extOf(file) {
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(file);
  return match ? match[1].toLowerCase() : '';
}

/**
 * @param {string} ext
 * @returns {'image'|'video'|'audio'|''} What a file of that extension holds
 */
export function mediaOf(ext) {
  const found = Object.entries(EXTENSIONS).find(([, list]) => list.includes(ext));
  return /** @type {any} */ (found ? found[0] : '');
}

/**
 * The takes on disk that were made from a description — whatever they were
 * made on: by a job, from the command line, as a card. This is how a
 * document that was written by hand finds what was generated for it.
 * @param {string} folder
 * @param {any} generate - A block or a description
 * @returns {Made[]} Cards first, then results, each group oldest first
 */
export function findMade(folder, generate) {
  let names;
  try {
    names = readdirSync(generateDir(folder));
  } catch {
    return []; // no folder yet: nothing was ever generated here
  }
  const metas = names
    .map((name) => (name.endsWith('.json') ? name.slice(0, -5) : ''))
    .filter((key) => KEY_PATTERN.test(key))
    .map((key) => readMeta(folder, key))
    .filter((meta) => meta && takeIsFor(generate, /** @type {any} */ (meta)));
  const when = (/** @type {any} */ meta) => `${meta.standIn ? 0 : 1}${meta.madeAt || ''}`;
  metas.sort((a, b) => when(a).localeCompare(when(b)));
  return metas.map((meta) => readMade(folder, meta.key)).filter(Boolean);
}
