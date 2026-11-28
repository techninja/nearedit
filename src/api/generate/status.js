/**
 * What `GET /generate/status` answers: the generators and whether each is
 * there, the presets with everything an inspector needs to offer them —
 * kind, knobs, limits, revision — and which preset a clip that names none
 * would get. Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate/status
 */

import { presetKnobs } from '#utils/generate/index.js';
import { BACKENDS } from './backends/index.js';
import { availability, candidates } from './choose.js';

/**
 * @typedef {Object} GenerateStatus
 * @property {{ id: string, name: string, setting: string, available: boolean, reason: string,
 *   detail: string, makes: string[] }[]} backends
 * @property {object[]} presets - `{ id, name, kind, backend, available,
 *   reason, revision, origin, limits, knobs, inputs, model, license,
 *   requires, note, problems }`: `knobs` is a parameter schema, `inputs`
 *   the names of the fields the preset fills, `reason` why it cannot be used
 * @property {{ image: string, video: string }} defaults - The preset a clip
 *   without one gets, by kind; '' when nothing can make that kind
 */

/**
 * @param {{ fresh?: boolean }} [options] - `fresh`: ask every generator again
 * @returns {Promise<GenerateStatus>}
 */
export async function generateStatus({ fresh = false } = {}) {
  const all = await candidates({ fresh });
  const backends = await Promise.all(
    Object.values(BACKENDS).map(async ({ id, name, setting }) => {
      const { available, reason, detail, makes } = await availability(id);
      return { id, name, setting, available, reason, detail, makes };
    }),
  );
  const presets = all.map(({ loaded, state }) => {
    const { preset, revision, origin, problems } = loaded;
    const broken = problems[0] ? `${problems[0].path} ${problems[0].message}`.trim() : '';
    const { id, name, kind, backend, limits, model, license, requires, note } = preset;
    return {
      ...{ id, name, kind, backend, available: state.available && !broken },
      ...{ reason: broken || state.reason, revision, origin, limits },
      ...{ knobs: presetKnobs(preset), inputs: Object.keys(preset.inputs) },
      ...{ model, license, requires, note, problems },
    };
  });
  // The default is for a description of words alone: a preset that needs no start picture.
  const first = (/** @type {string} */ kind) => {
    const ready = presets.filter((preset) => preset.kind === kind && preset.available);
    return (ready.find((preset) => !preset.inputs.includes('start')) || ready[0])?.id || '';
  };
  return { backends, presets, defaults: { image: first('image'), video: first('video') } };
}
