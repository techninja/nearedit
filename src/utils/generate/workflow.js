/**
 * A ComfyUI workflow in API format — `{ "<node id>": { class_type, inputs } }`,
 * what ComfyUI's "Export (API)" writes and its `/prompt` route takes — and
 * filling one from a request by the places a preset header names.
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § Presets.
 * @module utils/generate/workflow
 */

import { isPlainObject } from '#utils/edl/jsonBag.js';
import { PRESET_INPUTS, targetsOf } from './preset.js';

/** @typedef {import('./types.js').Preset} Preset */
/** @typedef {Record<string, { class_type: string, inputs: Record<string, any>, _meta?: any }>} Workflow */
/** @typedef {{ path: string, message: string }} Problem */

/**
 * @param {any} value
 * @returns {value is Workflow} True for a workflow in API format: every
 *   entry is a node with a class and inputs
 */
export function isApiWorkflow(value) {
  if (!isPlainObject(value)) return false;
  const nodes = Object.values(value);
  return (
    nodes.length > 0 &&
    nodes.every(
      (node) =>
        isPlainObject(node) && typeof node.class_type === 'string' && isPlainObject(node.inputs),
    )
  );
}

/**
 * @param {any} value
 * @returns {boolean} True for a workflow as ComfyUI's editor saves it — the
 *   wrong file: it has no input names, and `/prompt` does not take it
 */
export function isEditorWorkflow(value) {
  return isPlainObject(value) && Array.isArray(value.nodes) && Array.isArray(value.links);
}

/**
 * Every place a header writes to, with the field or knob it is for.
 * @param {Preset} preset
 * @returns {{ name: string, path: string, node: string, input: string, knob: boolean }[]}
 */
export function presetTargets(preset) {
  const fields = PRESET_INPUTS.flatMap((name) =>
    targetsOf(preset.inputs[name]).map(([node, input]) => ({
      ...{ name, path: `inputs.${name}`, node, input, knob: false },
    })),
  );
  const knobs = Object.entries(preset.knobs).flatMap(([name, knob]) =>
    targetsOf(knob.input).map(([node, input]) => ({
      ...{ name, path: `knobs.${name}.input`, node, input, knob: true },
    })),
  );
  return [...fields, ...knobs];
}

/**
 * What is wrong between a header and its workflow: a field mapped to a
 * node the workflow does not have, or to an input that node does not take.
 * @param {Preset} preset
 * @param {any} workflow
 * @returns {Problem[]}
 */
export function workflowProblems(preset, workflow) {
  if (isEditorWorkflow(workflow))
    return [
      {
        path: 'workflow',
        message:
          'is a workflow as the editor saves it — export it in API format (Workflow → Export (API))',
      },
    ];
  if (!isApiWorkflow(workflow))
    return [{ path: 'workflow', message: 'is not a ComfyUI workflow in API format' }];
  /** @type {Problem[]} */
  const problems = [];
  for (const { path, node, input } of presetTargets(preset)) {
    if (!Object.hasOwn(workflow, node))
      problems.push({ path, message: `names node ${node}, which the workflow does not have` });
    else if (!Object.hasOwn(workflow[node].inputs, input))
      problems.push({
        path,
        message: `names input "${input}" of node ${node} (${workflow[node].class_type}), which it does not have`,
      });
  }
  if (preset.output && !Object.hasOwn(workflow, preset.output))
    problems.push({ path: 'output', message: `names node ${preset.output}, which is not there` });
  return problems;
}

/**
 * Fill a workflow for one request: a copy with the prompt, the seed, the
 * size, the length and every knob written where the header says. A field
 * the header does not map is left as the workflow has it.
 * @param {Workflow} workflow
 * @param {Preset} preset
 * @param {{ prompt?: string, negative?: string, seed?: number, width?: number, height?: number,
 *   frames?: number, fps?: number, start?: string, knobs?: Record<string, any> }} values -
 *   `start`: the name the generator knows the uploaded start picture by
 * @returns {Workflow}
 */
export function fillWorkflow(workflow, preset, values) {
  /** @type {Workflow} */
  const graph = {};
  for (const [id, node] of Object.entries(workflow))
    graph[id] = { ...node, inputs: { ...node.inputs } };
  for (const { name, node, input, knob } of presetTargets(preset)) {
    const value = knob ? values.knobs?.[name] : /** @type {Record<string, any>} */ (values)[name];
    const unset = value === undefined || (name === 'start' && !knob && value === '');
    if (!unset && graph[node]) graph[node].inputs[input] = value;
  }
  return graph;
}
