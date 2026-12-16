/**
 * The header of a preset — the small file that says which inputs of a
 * generator workflow are the prompt, the seed, the size and the length,
 * which further knobs to show, and what the generator can make. Read from
 * whatever a `preset.json` holds, with everything that is wrong said in
 * plain words. Isomorphic and pure.
 * Contract: docs/app-spec/GENERATE.md § Presets.
 * @module utils/generate/preset
 */

import { isPlainObject, isSafeKey } from '#utils/edl/jsonBag.js';
import { KNOB_TYPES, cleanKnob } from './knobs.js';
import { cleanLimits } from './size.js';
import { cleanWords } from './values.js';

/** @typedef {import('./types.js').Preset} Preset */
/** @typedef {[string, string]} Target - `[node id, input name]` of a workflow */
/** @typedef {{ path: string, message: string }} Problem */

/** What a preset may be called: also the name of its folder. */
export const PRESET_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** The generators a preset can be for. */
export const PRESET_BACKENDS = Object.freeze(['comfyui', 'ollama', 'command']);
/** NearEdit's fields a preset can map onto its workflow. */
export const PRESET_INPUTS = Object.freeze([
  ...['prompt', 'negative', 'seed', 'width', 'height', 'frames', 'fps', 'start'],
]);
const MAX_KNOBS = 24;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** @param {unknown} value @returns {value is Target} */
const isTarget = (value) =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every((part) => typeof part === 'string' && part !== '' && part.length <= 200);

/**
 * The places a field goes to: one `[node, input]`, or several of them.
 * @param {unknown} value - As a header writes it
 * @returns {Target[]} `[]` for anything else
 */
export function targetsOf(value) {
  if (isTarget(value)) return [/** @type {Target} */ ([...value])];
  if (!Array.isArray(value) || !value.length || !value.every(isTarget)) return [];
  return value.map((pair) => /** @type {Target} */ ([...pair]));
}

/** @param {Target[]} targets @returns {Target|Target[]} One pair as a pair, as a header writes it */
const written = (targets) => (targets.length === 1 ? targets[0] : targets);

/**
 * Read a preset header.
 * @param {any} raw - The parsed `preset.json`
 * @param {string} [id] - The name of its folder, when the file names none
 * @returns {{ preset: Preset, problems: Problem[] }} The header with every
 *   field present, and what is wrong with it — a preset with problems is
 *   listed, and not used
 */
export function readPreset(raw, id = '') {
  /** @type {Problem[]} */
  const problems = [];
  const say = (/** @type {string} */ path, /** @type {string} */ message) =>
    void problems.push({ path, message });
  const from = isPlainObject(raw) ? raw : {};
  if (!isPlainObject(raw)) say('', 'must be a JSON object');
  const named = typeof from.id === 'string' ? from.id : id;
  if (!PRESET_ID.test(named)) say('id', 'must be lower-case letters, digits, - and _');
  const kind = from.kind === 'video' ? 'video' : 'image';
  if (from.kind !== 'image' && from.kind !== 'video') say('kind', 'must be "image" or "video"');
  const backend = PRESET_BACKENDS.includes(from.backend) ? from.backend : 'comfyui';
  if (backend !== from.backend) say('backend', `must be one of: ${PRESET_BACKENDS.join(', ')}`);
  const workflow =
    typeof from.workflow === 'string' && FILE.test(from.workflow) ? from.workflow : '';
  if (backend === 'comfyui' && !workflow)
    say('workflow', 'must name the workflow file beside it, exported in API format');

  /** @type {Record<string, Target|Target[]>} */
  const inputs = {};
  const given = isPlainObject(from.inputs) ? from.inputs : {};
  for (const name of Object.keys(given)) {
    const targets = targetsOf(given[name]);
    if (!PRESET_INPUTS.includes(name)) say(`inputs.${name}`, 'is not a field NearEdit fills');
    else if (!targets.length) say(`inputs.${name}`, 'must be [node id, input name]');
    else inputs[name] = written(targets);
  }
  if (backend === 'comfyui' && !inputs.prompt) say('inputs.prompt', 'is required');

  /** @type {Preset['knobs']} */
  const knobs = {};
  const dials = isPlainObject(from.knobs) ? from.knobs : {};
  for (const name of Object.keys(dials).filter(isSafeKey).slice(0, MAX_KNOBS)) {
    const knob = cleanKnob(dials[name], name);
    if (!knob) say(`knobs.${name}`, `needs a type (${KNOB_TYPES.join(', ')}) and a default of it`);
    else if (backend === 'comfyui' && !knob.input)
      say(`knobs.${name}.input`, 'must be [node id, input name]');
    else knobs[name] = knob;
  }
  const requires = (Array.isArray(from.requires) ? from.requires : [])
    .map((entry) => cleanWords(entry, 300))
    .filter(Boolean)
    .slice(0, 40);
  const text = (/** @type {unknown} */ value, /** @type {number} */ max) =>
    cleanWords(value, max).replace(/\s+/g, ' ');
  const preset = {
    ...{ id: PRESET_ID.test(named) ? named : '', name: text(from.name, 80) || named, kind },
    ...{ backend, workflow, inputs },
    output: typeof from.output === 'string' ? from.output.slice(0, 200) : '',
    ...{ limits: cleanLimits(from.limits), knobs },
    ...{ model: text(from.model, 200), license: text(from.license, 80), requires },
    note: text(from.note, 500),
  };
  return { preset: /** @type {Preset} */ (preset), problems };
}
