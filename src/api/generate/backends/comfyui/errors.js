/**
 * What ComfyUI says when it will not run a workflow, or stops in the
 * middle of one, as plain sentences that name the preset's field that was
 * wrong — "Checkpoint", not "node 4, ckpt_name" alone. The shapes are
 * those of ComfyUI's `execution.py`: `{ error, node_errors }` from
 * `POST /prompt`, and the `execution_error` message. Pure.
 * @module api/generate/backends/comfyui/errors
 */

import { presetTargets } from '#utils/generate/index.js';

/** @typedef {import('#utils/generate/types.js').Preset} Preset */

const MODEL_FILE = /\.(safetensors|ckpt|pt|pth|gguf|sft|bin)\b/i;

/**
 * What a preset calls an input of its workflow.
 * @param {Preset} preset
 * @param {string} node
 * @param {string} input
 * @returns {string} `“Checkpoint” (node 4, ckpt_name)`, or just the place
 */
export function fieldName(preset, node, input) {
  const place = `node ${node}, ${input}`;
  const target = presetTargets(preset).find((one) => one.node === node && one.input === input);
  if (!target) return place;
  const label = target.knob ? preset.knobs[target.name].label : target.name;
  return `“${label}” (${place})`;
}

/**
 * One of a node's errors, said plainly.
 * @param {Preset} preset
 * @param {string} node
 * @param {any} entry - `{ class_type, errors }` of `node_errors`
 * @param {any} error - `{ type, message, details, extra_info }`
 * @returns {string}
 */
function nodeSentence(preset, node, entry, error) {
  const input = String(error?.extra_info?.input_name ?? '');
  const where = input ? fieldName(preset, node, input) : `node ${node} (${entry?.class_type})`;
  const got = error?.extra_info?.received_value;
  if (error?.type === 'value_not_in_list') {
    const file = typeof got === 'string' && MODEL_FILE.test(got);
    const hint = file ? ' — the model file is not installed there' : '';
    return `${where}: ${JSON.stringify(got)} is not something this ComfyUI has${hint}`;
  }
  if (error?.type === 'required_input_missing')
    return `${where} has no value: the workflow file is incomplete`;
  const details = error?.details && error.details !== input ? ` (${error.details})` : '';
  return `${where}: ${error?.message || 'was refused'}${details}`;
}

/**
 * Why ComfyUI refused a workflow.
 * @param {any} body - The answer of `POST /prompt`: `{ error, node_errors }`
 * @param {Preset} preset
 * @returns {string} One or a few sentences
 */
export function refusalMessage(body, preset) {
  const sentences = Object.entries(body?.node_errors || {}).flatMap(([node, entry]) =>
    (Array.isArray(entry?.errors) ? entry.errors : []).map((error) =>
      nodeSentence(preset, node, entry, error),
    ),
  );
  if (sentences.length)
    return `ComfyUI will not run “${preset.name}”: ${sentences.slice(0, 4).join('; ')}`;
  const { type, message, details } = body?.error || {};
  if (type === 'missing_node_type')
    return `ComfyUI cannot run “${preset.name}”: ${message} (${details})`;
  const more = details ? `: ${details}` : '';
  return `ComfyUI will not run “${preset.name}”: ${message || 'no reason given'}${more}`;
}

/**
 * Why a run stopped in the middle.
 * @param {any} data - The `execution_error` message: `{ node_id, node_type,
 *   exception_message, exception_type }`
 * @returns {string}
 */
export function executionMessage(data) {
  const said = String(data?.exception_message || data?.exception_type || 'no reason given');
  const first = said.split('\n').find((line) => line.trim()) || said;
  const memory = /out of memory|OutOfMemory|\bOOM\b/i.test(`${said} ${data?.exception_type}`);
  const hint = memory
    ? ' The graphics card ran out of memory: try a smaller size or a shorter clip.'
    : '';
  return `ComfyUI stopped at node ${data?.node_id} (${data?.node_type}): ${first.trim()}.${hint}`;
}
