/**
 * The further parts of a ComfyUI workflow an import recognises: the frame
 * rate a video is written at, the picture it starts from, the knobs worth
 * showing (steps, guidance, the checkpoint) and the model files it needs.
 * Isomorphic and pure.
 * @module utils/generate/importExtras
 */

import { sourceOf, upstream, valueAt } from './importGraph.js';

/** @typedef {import('./workflow.js').Workflow} Workflow */
/** @typedef {[string, string]} Target */

const RATES = ['fps', 'frame_rate'];
/** What a model file is called. */
const MODEL_FILE = /\.(safetensors|ckpt|pt|pth|gguf|sft|bin|onnx)$/i;

/**
 * @param {Workflow} workflow
 * @param {string[]} chain - `upstream` of the saver
 * @returns {{ target: Target, value: number } | null} The frame rate the
 *   video is written at
 */
export function findRate(workflow, chain) {
  for (const id of chain) {
    const rate = RATES.map((name) => valueAt(workflow, id, name, 'number')).find(Boolean);
    if (rate) return rate;
  }
  return null;
}

/**
 * The picture a video starts from: the image loader behind a `start_image`
 * input, or the only image loader the result depends on.
 * @param {Workflow} workflow
 * @param {string[]} chain - `upstream` of the saver
 * @returns {Target|null}
 */
export function findStart(workflow, chain) {
  const loader = (/** @type {string} */ id) =>
    /^LoadImage/.test(workflow[id].class_type) && typeof workflow[id].inputs.image === 'string';
  const wired = chain
    .map((id) => sourceOf(workflow, id, 'start_image') || sourceOf(workflow, id, 'image'))
    .map((from) => from && upstream(workflow, from, 20).find(loader))
    .find(Boolean);
  const loaders = chain.filter(loader);
  const id = wired || (loaders.length === 1 ? loaders[0] : '');
  return id ? [id, 'image'] : null;
}

/**
 * The knobs worth showing: the samplers' steps and guidance, and the
 * checkpoint when the workflow loads one.
 * @param {Workflow} workflow
 * @param {string[]} samplers
 * @param {string[]} chain - `upstream` of the saver
 * @returns {Record<string, any>} Knobs as a header writes them
 */
export function findKnobs(workflow, samplers, chain) {
  /** @type {Record<string, any>} */
  const knobs = {};
  const dial = (
    /** @type {string} */ name,
    /** @type {string} */ input,
    /** @type {any} */ rest,
  ) => {
    const found = samplers.map((id) => valueAt(workflow, id, input, 'number')).filter(Boolean);
    const same = found.filter((one) => one.value === found[0].value);
    const places = same
      .map((one) => one.target)
      .filter((t, i, all) => all.findIndex((o) => o[0] === t[0] && o[1] === t[1]) === i);
    if (!places.length) return;
    const where = places.length === 1 ? places[0] : places;
    knobs[name] = { input: where, type: 'number', default: found[0].value, ...rest };
  };
  dial('steps', 'steps', { min: 1, max: 100, step: 1, label: 'Steps' });
  dial('cfg', 'cfg', { min: 0, max: 30, step: 0.1, label: 'Guidance' });
  const loader = chain.find((id) => typeof workflow[id].inputs.ckpt_name === 'string');
  if (loader)
    knobs.checkpoint = {
      ...{ input: [loader, 'ckpt_name'], type: 'text', label: 'Checkpoint' },
      default: workflow[loader].inputs.ckpt_name,
    };
  return knobs;
}

/**
 * The model files a workflow names, for the header's `requires`.
 * @param {Workflow} workflow
 * @returns {string[]} `CheckpointLoaderSimple: v1-5-pruned-emaonly.safetensors`
 */
export function findRequires(workflow) {
  /** @type {string[]} */
  const needs = [];
  for (const node of Object.values(workflow)) {
    for (const value of Object.values(node.inputs)) {
      const line = `${node.class_type}: ${value}`;
      if (typeof value === 'string' && MODEL_FILE.test(value) && !needs.includes(line))
        needs.push(line);
    }
  }
  return needs.slice(0, 40);
}
