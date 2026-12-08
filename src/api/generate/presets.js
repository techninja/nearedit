/**
 * The preset store: one folder a preset, `preset.json` and — for ComfyUI —
 * the workflow exported in API format. Presets shipped with NearEdit are in
 * `workflows/` of the repository; one in the data folder
 * (`<data>/workflows/<id>/`) with the same id wins. Each is read when it
 * is asked for: a file somebody is editing takes effect at once, and its
 * revision — a hash of both files — changes with it.
 * Contract: docs/app-spec/GENERATE.md § Presets.
 * @module api/generate/presets
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESET_ID, readPreset, workflowProblems } from '#utils/generate/index.js';
import { getConfig } from '../lib/config.js';

/** @typedef {import('#utils/generate/types.js').Preset} Preset */

/**
 * @typedef {Object} Loaded - A preset as the store hands it out
 * @property {Preset} preset
 * @property {any} workflow - comfyui: the parsed workflow; null otherwise or when unreadable
 * @property {string} revision - 20 hex digits of the SHA-256 of both files
 * @property {'data'|'shipped'|'builtin'} origin
 * @property {string} folder - '' for a built-in preset
 * @property {{ path: string, message: string }[]} problems - Why it cannot
 *   be used; empty for a preset that can
 */

/** The presets that come with NearEdit. */
export const SHIPPED_DIR = fileURLToPath(new URL('../../../workflows', import.meta.url));
export const HEADER_FILE = 'preset.json';

/** NearEdit's own data folder: the command line runs from anywhere and still finds what is there. */
const OWN_DIR = fileURLToPath(new URL('../../../data/workflows', import.meta.url));

/**
 * @returns {{ dir: string, origin: 'data'|'shipped' }[]} Where presets are
 *   looked for, the place that wins first: the data folder in use, then
 *   NearEdit's own data folder, then what ships with it
 */
export function presetDirs() {
  const dir = getConfig().generate.workflowsDir;
  /** @type {{ dir: string, origin: 'data'|'shipped' }[]} */
  const own = dir === OWN_DIR ? [] : [{ dir: OWN_DIR, origin: 'data' }];
  return [{ dir, origin: 'data' }, ...own, { dir: SHIPPED_DIR, origin: 'shipped' }];
}

/**
 * @returns {string} Where a preset somebody makes is written: the data
 *   folder that is set — or, with none set, NearEdit's own, wherever the
 *   command line is run from
 */
export function ownPresetDir() {
  const set = process.env.NEAREDIT_WORKFLOWS_DIR || process.env.NEAREDIT_DATA_DIR;
  return set ? getConfig().generate.workflowsDir : OWN_DIR;
}

/**
 * @param {string} file
 * @returns {{ text: string, json: any, error: string }}
 */
function readJsonFile(file) {
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
    return { text, json: JSON.parse(text), error: '' };
  } catch (err) {
    const missing = /** @type {any} */ (err).code === 'ENOENT';
    return { text, json: null, error: missing ? 'is not there' : `is not JSON: ${err.message}` };
  }
}

/**
 * Read the preset in one folder.
 * @param {string} folder
 * @param {string} id - The folder's name
 * @param {Loaded['origin']} origin
 * @returns {Loaded}
 */
export function readPresetFolder(folder, id, origin) {
  const header = readJsonFile(join(folder, HEADER_FILE));
  const { preset, problems } = readPreset(header.json ?? {}, id);
  if (header.error)
    problems.splice(0, problems.length, { path: HEADER_FILE, message: header.error });
  else if (preset.id !== id)
    problems.push({ path: 'id', message: `must be the name of its folder, "${id}"` });
  const hash = createHash('sha256').update(header.text);
  let workflow = null;
  if (preset.backend === 'comfyui' && preset.workflow) {
    const file = readJsonFile(join(folder, preset.workflow));
    hash.update('\n').update(file.text);
    if (file.error)
      problems.push({ path: 'workflow', message: `${preset.workflow} ${file.error}` });
    else {
      workflow = file.json;
      problems.push(...workflowProblems(preset, workflow));
    }
  }
  return { preset, workflow, revision: hash.digest('hex').slice(0, 20), origin, folder, problems };
}

/**
 * @param {string} dir
 * @returns {string[]} The folders in it that could be presets, by name
 */
function presetIds(dir) {
  try {
    return readdirSync(dir)
      .filter((name) => PRESET_ID.test(name) && statSync(join(dir, name)).isDirectory())
      .filter((name) => existsSync(join(dir, name, HEADER_FILE)))
      .sort();
  } catch {
    return []; // no such folder: nobody has made a preset of their own yet
  }
}

/**
 * Every preset in the store, each id once: the data folder's first.
 * @returns {Loaded[]}
 */
export function listPresets() {
  /** @type {Map<string, Loaded>} */
  const found = new Map();
  for (const { dir, origin } of presetDirs()) {
    for (const id of presetIds(dir)) {
      if (!found.has(id)) found.set(id, readPresetFolder(join(dir, id), id, origin));
    }
  }
  return [...found.values()];
}

/**
 * @param {string} id
 * @returns {Loaded|null} The preset of that id; null when there is none
 */
export function loadPreset(id) {
  if (!PRESET_ID.test(id)) return null;
  for (const { dir, origin } of presetDirs()) {
    const folder = join(dir, id);
    if (existsSync(join(folder, HEADER_FILE))) return readPresetFolder(folder, id, origin);
  }
  return null;
}
