/**
 * Recognising the usual parts of a ComfyUI workflow: the node that saves
 * the result, the samplers, the text encoders that feed a sampler's
 * positive and negative, the seed, the latent with its size and length,
 * (the frame rate, a start picture and the knobs are in `importExtras.js`).
 * By the names ComfyUI's own nodes use — a workflow built from other nodes is recognised as far as
 * they use the same input names. Isomorphic and pure.
 * @module utils/generate/importParts
 */

import { follow, isLink, nodeIds, sourceOf, upstream, valueAt } from './importGraph.js';

/** @typedef {import('./workflow.js').Workflow} Workflow */
/** @typedef {[string, string]} Target */

/** Nodes that write a video file, and nodes that write a picture. */
const VIDEO_SAVERS = ['SaveVideo', 'SaveWEBM', 'SaveAnimatedWEBP', 'SaveAnimatedPNG'];
const VIDEO_SAVER = /VideoCombine|SaveVideo|SaveWEBM|SaveAnimated/i;
const SAMPLERS = ['KSampler', 'KSamplerAdvanced', 'SamplerCustom', 'SamplerCustomAdvanced'];
/** The inputs of a text encoder that hold what a person wrote. */
const WORDS = ['text', 'prompt', 'text_g', 'text_l', 'clip_l', 'clip_g', 't5xxl'];
const LENGTHS = ['length', 'num_frames', 'frames', 'video_length', 'frame_count'];

/**
 * The node whose file is the result: one that saves a video when there is
 * one, otherwise the first that saves a picture.
 * @param {Workflow} workflow
 * @returns {{ id: string, video: boolean } | null}
 */
export function findSaver(workflow) {
  const ids = nodeIds(workflow);
  const kind = (/** @type {string} */ id) => workflow[id].class_type;
  const video = ids.find((id) => VIDEO_SAVERS.includes(kind(id)) || VIDEO_SAVER.test(kind(id)));
  if (video) return { id: video, video: true };
  const picture =
    ids.find((id) => /^Save/.test(kind(id))) || ids.find((id) => /Preview/.test(kind(id)));
  return picture ? { id: picture, video: false } : null;
}

/**
 * @param {Workflow} workflow
 * @param {string[]} chain - `upstream` of the saver
 * @returns {string[]} The samplers the result comes through, the last one first
 */
export function findSamplers(workflow, chain) {
  const known = chain.filter((id) => SAMPLERS.includes(workflow[id].class_type));
  if (known.length) return known;
  // Any other sampler shows itself by what it takes.
  return chain.filter((id) => {
    const { inputs } = workflow[id];
    return isLink(inputs.positive) && isLink(inputs.negative) && isLink(inputs.latent_image);
  });
}

/**
 * The places a prompt is written: the text inputs of the encoder a
 * sampler's `positive` (or `negative`) comes from, through every node that
 * passes conditioning on.
 * @param {Workflow} workflow
 * @param {string} sampler
 * @param {'positive'|'negative'} role
 * @returns {{ targets: Target[], value: string }}
 */
export function findWords(workflow, sampler, role) {
  // A custom sampler takes its conditioning through a guider.
  const guider = sourceOf(workflow, sampler, 'guider');
  const start =
    sourceOf(workflow, guider || sampler, role) ||
    (role === 'positive' ? sourceOf(workflow, guider || sampler, 'conditioning') : '');
  const words = (/** @type {string} */ id) =>
    WORDS.map((name) => valueAt(workflow, id, name, 'string')).filter(Boolean);
  const encoder = follow(workflow, start, [role, 'conditioning'], (id) => words(id).length > 0);
  const found = encoder ? words(encoder) : [];
  return { targets: found.map((one) => one.target), value: found[0]?.value ?? '' };
}

/**
 * Where the noise is seeded: each sampler that adds noise, or the noise
 * node of a custom sampler.
 * @param {Workflow} workflow
 * @param {string[]} samplers
 * @returns {Target[]}
 */
export function findSeeds(workflow, samplers) {
  /** @type {Target[]} */
  const seeds = [];
  for (const id of samplers) {
    const { inputs } = workflow[id];
    const noise = sourceOf(workflow, id, 'noise');
    const from = noise && valueAt(workflow, noise, 'noise_seed', 'number') ? noise : id;
    const name = ['seed', 'noise_seed'].find((key) => valueAt(workflow, from, key, 'number'));
    if (!name || inputs.add_noise === 'disable') continue;
    const { target } = valueAt(workflow, from, name, 'number');
    if (!seeds.some(([node, input]) => node === target[0] && input === target[1]))
      seeds.push(target);
  }
  return seeds;
}

/**
 * The latent a sampler starts from: the nearest node up its `latent_image`
 * that has a width and a height, with its length when it makes a video.
 * @param {Workflow} workflow
 * @param {string} sampler
 * @returns {{ id: string, width: any, height: any, frames: any } | null}
 *   Each of the three: `{ target, value }` or null
 */
export function findLatent(workflow, sampler) {
  const start = sourceOf(workflow, sampler, 'latent_image');
  const sized = (/** @type {string} */ id) =>
    valueAt(workflow, id, 'width', 'number') && valueAt(workflow, id, 'height', 'number');
  const id = upstream(workflow, start, 40).find(sized);
  if (!id) return null;
  const length = LENGTHS.map((name) => valueAt(workflow, id, name, 'number')).find(Boolean);
  return {
    ...{ id, width: valueAt(workflow, id, 'width', 'number') },
    ...{ height: valueAt(workflow, id, 'height', 'number'), frames: length || null },
  };
}
