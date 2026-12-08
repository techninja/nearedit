/**
 * The conformance check of a ComfyUI preset against a real ComfyUI — what
 * `nearedit generate check` runs on a machine that has one: is ComfyUI
 * there, does it have every node the workflow uses and every model and
 * sampler it names (`/object_info`), do the preset's inputs exist on their
 * nodes — and, when asked, does a smallest-possible generation come back.
 * Each step is reported as it ends. Contract: GENERATE.md § Finishing it
 * on a real machine; GENERATE-SETUP.md.
 * @module api/generate/backends/comfyui/check
 */

import { planRequest, presetTargets } from '#utils/generate/index.js';

const TEST_IMAGE = new URL('../../../../logo/png/icon-512.png', import.meta.url).pathname;
import { describeStats } from '../comfyui.js';
import { fieldName } from './errors.js';

/** @typedef {import('../../presets.js').Loaded} Loaded */
/** @typedef {{ name: string, ok: boolean, detail: string }} Step */

/**
 * The options of a list input of a node class, in either shape ComfyUI uses.
 * @param {any} spec - `[[…options], {}]` or `['COMBO', { options }]`
 * @returns {any[]|null} null when the input is not a list
 */
function optionsOf(spec) {
  if (!Array.isArray(spec)) return null;
  if (Array.isArray(spec[0])) return spec[0];
  return spec[0] === 'COMBO' && Array.isArray(spec[1]?.options) ? spec[1].options : null;
}

/** @param {any} info - One class of `/object_info` @returns {Record<string, any>} Its inputs */
const inputsOf = (info) => ({ ...info?.input?.required, ...info?.input?.optional });

/**
 * What a workflow needs that a ComfyUI does not have.
 * @param {Loaded} loaded
 * @param {Record<string, any>} info - The answer of `/object_info`
 * @returns {{ nodes: string[], values: string[], inputs: string[] }} Missing
 *   node classes, values that are in no list (a model file, a sampler), and
 *   preset inputs their node does not take
 */
export function missingIn(loaded, info) {
  const { preset, workflow } = loaded;
  const missing = { nodes: /** @type {string[]} */ ([]), values: [], inputs: [] };
  for (const [id, node] of Object.entries(workflow || {})) {
    const known = info[node.class_type];
    if (!known) {
      if (!missing.nodes.includes(node.class_type)) missing.nodes.push(node.class_type);
      continue;
    }
    for (const [name, value] of Object.entries(node.inputs)) {
      const options = optionsOf(inputsOf(known)[name]);
      // An image loader's list is what was uploaded: a start picture is uploaded for each run.
      const filled = presetTargets(preset).some(
        (t) => t.node === id && t.input === name && !t.knob,
      );
      if (!options || filled || Array.isArray(value) || options.includes(value)) continue;
      missing.values.push(`${fieldName(preset, id, name)}: ${JSON.stringify(value)}`);
    }
  }
  for (const { node, input } of presetTargets(preset)) {
    const known = info[workflow?.[node]?.class_type];
    if (known && !Object.hasOwn(inputsOf(known), input))
      missing.inputs.push(`${fieldName(preset, node, input)} of ${workflow[node].class_type}`);
  }
  return missing;
}

/**
 * The smallest request a preset can make: its smallest size, its shortest
 * clip, its fewest steps.
 * @param {Loaded} loaded
 * @returns {import('#utils/generate/types.js').GenerateRequest}
 */
export function smallestRequest(loaded) {
  const { preset, revision } = loaded;
  const sizes = [...preset.limits.sizes].sort((a, b) => a[0] * a[1] - b[0] * b[1]);
  const [width, height] = sizes[0] || [256, 256];
  const tiny = { ...preset, limits: { ...preset.limits, sizes: sizes.slice(0, 1) } };
  const steps = preset.knobs.steps?.type === 'number' ? { steps: preset.knobs.steps.min ?? 1 } : {};
  const description = {
    ...{ kind: preset.kind, prompt: 'a red apple on a white table', seed: 1 },
    ...{ preset: preset.id, settings: steps },
  };
  const shape = { width, height, fps: preset.limits.fps || 16, seconds: 0.01 };
  const start = preset.inputs.start ? TEST_IMAGE : '';
  return planRequest(description, { preset: tiny, revision, start, ...shape });
}

/**
 * Check a preset against a ComfyUI.
 * @param {Loaded} loaded
 * @param {ReturnType<import('./client.js').comfyClient>} client
 * @param {{ onStep?: (step: Step) => void,
 *   run?: (request: import('#utils/generate/types.js').GenerateRequest) => Promise<string> }} [options] -
 *   `run`: make the smallest request and say what came back; without it
 *   nothing is generated
 * @returns {Promise<Step[]>} Every step that was reached; the check stops
 *   at the first that fails
 */
export async function checkPreset(loaded, client, { onStep, run } = {}) {
  /** @type {Step[]} */
  const steps = [];
  const step = (/** @type {string} */ name, /** @type {string[]|string} */ wrong, detail = '') => {
    const lacks = [wrong].flat().filter(Boolean);
    const one = { name, ok: !lacks.length, detail: lacks.length ? lacks.join('; ') : detail };
    steps.push(one);
    onStep?.(one);
    return one.ok;
  };
  const tried = async (/** @type {string} */ name, /** @type {() => Promise<string>} */ work) => {
    const said = await work().then(
      (detail) => ({ detail, wrong: '' }),
      (err) => ({ detail: '', wrong: err.message }),
    );
    return step(name, said.wrong, said.detail);
  };
  const { preset, problems } = loaded;
  const files = problems.map(({ path, message }) => `${path} ${message}`);
  if (
    !step(
      `The preset “${preset.id}” and its workflow can be read`,
      files,
      `revision ${loaded.revision}`,
    )
  )
    return steps;
  /** @type {any} */
  let info = {};
  if (!(await tried('ComfyUI answers', async () => describeStats(await client.stats()))))
    return steps;
  const listed = async () => {
    info = await client.objectInfo();
    return `${Object.keys(info).length} node types`;
  };
  if (!(await tried('ComfyUI lists its nodes', listed))) return steps;
  const missing = missingIn(loaded, info);
  const count = Object.keys(loaded.workflow).length;
  const ok = [
    step('Every node of the workflow is installed', missing.nodes, `${count} nodes`),
    step('Every model, sampler and option the workflow names is there', missing.values),
    step('Every input the preset fills exists on its node', missing.inputs),
  ];
  if (ok.every(Boolean) && run)
    await tried('A smallest generation comes back', () => run(smallestRequest(loaded)));
  return steps;
}
