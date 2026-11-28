/**
 * From a workflow somebody exported from their own ComfyUI to a preset
 * header: the usual nodes are recognised — the text encoders by which one
 * feeds the sampler's positive and negative, the sampler's seed, the
 * latent's size and length, the node that saves, an image loader for a
 * start picture — and written down as the header's `inputs`, for the
 * person to review. What is not found is said, not guessed.
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § Presets.
 * @module utils/generate/import
 */

import { findKnobs, findRate, findRequires, findStart } from './importExtras.js';
import { upstream } from './importGraph.js';
import { findLatent, findSamplers, findSaver, findSeeds, findWords } from './importParts.js';
import { PRESET_ID } from './preset.js';
import { isApiWorkflow, isEditorWorkflow } from './workflow.js';

/** @typedef {[string, string]} Target */

/** A header writes one place as a pair, several as a list. */
const written = (/** @type {Target[]} */ targets) => (targets.length === 1 ? targets[0] : targets);

/**
 * The sizes to offer: the workflow's own, the same turned on its side, and
 * a square of about the same area.
 * @param {number} width
 * @param {number} height
 * @param {number} multiple
 * @returns {[number, number][]}
 */
function sizesAround(width, height, multiple) {
  const side = Math.max(multiple, Math.round(Math.sqrt(width * height) / multiple) * multiple);
  /** @type {[number, number][]} */
  const sizes = [[width, height]];
  for (const [w, h] of [
    [height, width],
    [side, side],
  ]) {
    if (!sizes.some((size) => size[0] === w && size[1] === h)) sizes.push([w, h]);
  }
  return sizes;
}

/**
 * Write a preset header for a workflow.
 * @param {any} workflow - The parsed file: a workflow in API format
 * @param {{ id?: string, name?: string }} [options]
 * @returns {{ preset: Record<string, any>|null, found: string[], missing: string[] }}
 *   `preset`: the header as `preset.json` holds it (null when the file is
 *   not a workflow in API format — `missing` says why); `found`: what was
 *   recognised, one line each; `missing`: what was not, and what to do
 */
export function importWorkflow(workflow, options = {}) {
  if (isEditorWorkflow(workflow))
    return {
      ...{ preset: null, found: [] },
      missing: [
        'This is a workflow as the editor saves it. Export it in API format: in ComfyUI, ' +
          'Workflow → Export (API) — that file names every input.',
      ],
    };
  if (!isApiWorkflow(workflow))
    return { preset: null, found: [], missing: ['This is not a ComfyUI workflow in API format.'] };
  /** @type {string[]} */
  const found = [];
  /** @type {string[]} */
  const missing = [];
  /** @type {Record<string, any>} */
  const inputs = {};
  const at = (/** @type {Target} */ [node, input]) =>
    `node ${node} (${workflow[node].class_type}) ${input}`;
  const take = (/** @type {string} */ name, /** @type {Target[]} */ targets, why = '') => {
    if (!targets.length) return void (why && missing.push(why));
    inputs[name] = written(targets);
    found.push(`${name} → ${targets.map(at).join(', ')}`);
  };

  const saver = findSaver(workflow);
  if (!saver) missing.push('No node that saves the result (Save Image, Save Video) was found.');
  const chain = saver ? upstream(workflow, saver.id) : Object.keys(workflow);
  const samplers = findSamplers(workflow, chain);
  if (!samplers.length) missing.push('No sampler was found: map prompt and seed by hand.');
  const sampler = samplers[0] || '';
  const positive = sampler ? findWords(workflow, sampler, 'positive') : { targets: [], value: '' };
  const negative = sampler ? findWords(workflow, sampler, 'negative') : { targets: [], value: '' };
  take('prompt', positive.targets, 'The text encoder behind the sampler’s positive was not found.');
  const shared = negative.targets.some(([node]) => positive.targets.some(([id]) => id === node));
  take('negative', shared ? [] : negative.targets);
  if (!inputs.negative) missing.push('No negative prompt of its own: “negative” is left unmapped.');
  take('seed', findSeeds(workflow, samplers), 'No seed was found: every take would be the same.');
  const latent = sampler ? findLatent(workflow, sampler) : null;
  if (latent) {
    take('width', [latent.width.target]);
    take('height', [latent.height.target]);
    if (latent.frames) take('frames', [latent.frames.target]);
  } else missing.push('No latent with a width and a height was found: the size stays as it is.');
  const rate = saver?.video || latent?.frames ? findRate(workflow, chain) : null;
  if (rate) take('fps', [rate.target]);
  const start = findStart(workflow, chain);
  if (start) take('start', [start]);

  const video = Boolean(saver?.video || latent?.frames);
  const [width, height] = [latent?.width.value || 1024, latent?.height.value || 1024];
  const multiple = width % 16 || height % 16 ? 8 : 16;
  const frames = latent?.frames?.value || 0;
  const fps = rate?.value || 0;
  /** @type {Record<string, any>} */
  const limits = { sizes: sizesAround(width, height, multiple), multiple, maxSeconds: 0 };
  if (video && frames > 1) {
    const stepped = (frames - 1) % 4 === 0;
    Object.assign(limits, { fps, maxSeconds: fps ? Number((frames / fps).toFixed(2)) : 0 });
    limits.frames = { step: stepped ? 4 : 1, offset: stepped ? 1 : 0, max: frames };
  }
  const id = PRESET_ID.test(options.id || '') ? options.id : 'imported';
  const preset = {
    ...{ id, name: options.name || id, kind: video ? 'video' : 'image', backend: 'comfyui' },
    ...{ workflow: 'workflow.json', inputs, output: saver?.id || '', limits },
    ...{ knobs: findKnobs(workflow, samplers, chain), model: '', license: '' },
    ...{ requires: findRequires(workflow) },
    note: 'Imported — review the inputs, name the model and its licence, then run: nearedit generate check',
  };
  return { preset, found, missing };
}
