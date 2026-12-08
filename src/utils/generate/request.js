/**
 * From a clip's description to a request a generator can run: the preset
 * decides the size and the length, the knobs get their values, and the key
 * of the file is known before anything is made. The same function runs in
 * the browser (to know a key) and on the server (to make the file).
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § Server.
 * @module utils/generate/request
 */

import { describe } from './block.js';
import { basisText, generateKey } from './key.js';
import { resolveKnobs } from './knobs.js';
import { kindOf } from './kinds.js';
import { chooseFrames, chooseSize } from './size.js';

/** @typedef {import('./types.js').GenerateRequest} GenerateRequest */
/** @typedef {import('./types.js').Preset} Preset */

/**
 * @typedef {Object} RequestContext
 * @property {Preset} preset - The preset in use
 * @property {string} revision - What the generator runs: the preset's
 *   revision, a model, the digest of a command
 * @property {number} width - Of the timeline
 * @property {number} height
 * @property {number} fps - Of the timeline
 * @property {number} seconds - The wish: the clip's length
 * @property {string} [start] - The start picture, absolute; '' for none
 * @property {string} [startId] - The start picture as it is now: `<bytes>-<mtime>`
 * @property {string} [backend] - Default: the preset's
 */

/** @param {number} seconds @returns {string} "4.06 s" */
const shown = (seconds) => `${Number(seconds.toFixed(2))} s`;

/**
 * Plan a request.
 * @param {any} generate - A clip's `generate` block, or a description
 * @param {RequestContext} context
 * @returns {GenerateRequest}
 */
export function planRequest(generate, context) {
  const description = describe(generate);
  const { preset } = context;
  const media = kindOf(description.kind)?.media;
  const video = media === 'video';
  // Sound has no size: the shape of the timeline is nothing to its key.
  const size =
    media === 'audio'
      ? { width: 0, height: 0 }
      : chooseSize(preset.limits, context.width, context.height);
  const length = video
    ? chooseFrames(preset.limits, context.seconds, context.fps)
    : { frames: 0, fps: 0, seconds: 0, shortened: false };
  const backend = context.backend || preset.backend;
  const basis = basisText({
    ...{ backend, revision: context.revision, ...size },
    ...{ frames: length.frames, fps: length.fps, start: context.startId || '' },
  });
  const notes = [];
  if (length.shortened)
    notes.push(
      `Asked for ${shown(context.seconds)}; “${preset.name}” makes ${shown(length.seconds)}`,
    );
  return {
    ...{ kind: description.kind, key: generateKey(description, basis), basis, description },
    ...{ prompt: description.prompt ?? '', negative: description.negative ?? '' },
    ...{ seed: description.seed ?? 0, start: context.start || '' },
    knobs: resolveKnobs(preset, description.settings),
    ...size,
    ...{ frames: length.frames, fps: length.fps, seconds: length.seconds },
    ...{ backend, preset: preset.id, notes },
  };
}
