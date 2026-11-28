/**
 * The validation the real `POST /prompt` does before it queues a workflow
 * (ComfyUI's `execution.validate_prompt`), for the stand-in: a class that
 * is not installed, a required input that is missing, a value that is not
 * in a list — a model file that is not there — or outside its limits, a
 * picture that was never uploaded. Errors have ComfyUI's own shape and
 * wording. Not a test file itself.
 * @module tests/generate/comfyStubValidate
 */

import { NODES, optionsOf } from './comfyStubNodes.js';

/**
 * Check one node's inputs.
 * @param {any} node
 * @param {Record<string, any>} prompt
 * @param {Set<string>} uploads - The pictures that were uploaded
 * @returns {any[]} Its errors, in ComfyUI's shape
 */
function nodeErrors(node, prompt, uploads) {
  const spec = NODES[node.class_type];
  const errors = [];
  const fail = (
    /** @type {string} */ type,
    /** @type {string} */ message,
    /** @type {string} */ details,
    /** @type {object} */ extra,
  ) => void errors.push({ type, message, details, extra_info: extra });
  for (const [name, input] of Object.entries({ ...spec.required, ...spec.optional })) {
    const value = node.inputs[name];
    const info = { input_name: name, received_value: value };
    if (value === undefined) {
      if (Object.hasOwn(spec.required, name))
        fail('required_input_missing', 'Required input is missing', name, { input_name: name });
    } else if (Array.isArray(value)) {
      if (!prompt[value[0]])
        fail(
          'bad_linked_input',
          'Bad linked input, must be a length-2 list of [node_id, slot_index]',
          name,
          info,
        );
    } else if (node.class_type === 'LoadImage') {
      if (!uploads.has(value))
        fail(
          'custom_validation_failed',
          'Custom validation failed for node',
          `image - Invalid image file: ${value}`,
          info,
        );
    } else if (optionsOf(input)) {
      const options = optionsOf(input);
      const shown =
        options.length > 20
          ? `(list of length ${options.length})`
          : `[${options.map((o) => `'${o}'`).join(', ')}]`;
      if (!options.includes(value))
        fail('value_not_in_list', 'Value not in list', `${name}: '${value}' not in ${shown}`, info);
    } else if (input[0] === 'INT' || input[0] === 'FLOAT') {
      if (value < input[1].min)
        fail(
          'value_smaller_than_min',
          `Value ${value} smaller than min of ${input[1].min}`,
          name,
          info,
        );
      if (value > input[1].max)
        fail(
          'value_bigger_than_max',
          `Value ${value} bigger than max of ${input[1].max}`,
          name,
          info,
        );
    }
  }
  return errors;
}

/**
 * Validate a workflow as ComfyUI does before queueing it.
 * @param {Record<string, any>} prompt
 * @param {Set<string>} uploads
 * @returns {{ error: object, node_errors: Record<string, any> } | null} null when it may run
 */
export function validatePrompt(prompt, uploads) {
  const error = (
    /** @type {string} */ type,
    /** @type {string} */ message,
    details = '',
    extra = {},
  ) => ({
    error: { type, message, details, extra_info: extra },
    node_errors: {},
  });
  for (const [id, node] of Object.entries(prompt)) {
    if (NODES[node?.class_type]) continue;
    const title = node?._meta?.title || node?.class_type;
    return error(
      'missing_node_type',
      `Node '${title}' not found. The custom node may not be installed.`,
      `Node ID '#${id}'`,
      {
        ...{ node_id: id, class_type: node?.class_type, node_title: title },
      },
    );
  }
  const outputs = Object.keys(prompt).filter((id) => NODES[prompt[id].class_type].output);
  if (!outputs.length) return error('prompt_no_outputs', 'Prompt has no outputs');
  /** @type {Record<string, any>} */
  const failed = {};
  for (const [id, node] of Object.entries(prompt)) {
    const errors = nodeErrors(node, prompt, uploads);
    if (errors.length)
      failed[id] = { errors, dependent_outputs: outputs, class_type: node.class_type };
  }
  if (!Object.keys(failed).length) return null;
  const lines = Object.values(failed).flatMap((entry) =>
    entry.errors.map((/** @type {any} */ e) => `${e.message}: ${e.details}`),
  );
  return {
    ...error(
      'prompt_outputs_failed_validation',
      'Prompt outputs failed validation',
      lines.join('\n'),
    ),
    node_errors: failed,
  };
}
