/**
 * Generated clips, the pure half — everything about a clip that is
 * described instead of filmed that needs no generator and no file: the
 * `generate` block of a clip, the key of a generated file, takes and the
 * state of a clip, the header of a preset with its knobs, filling a
 * ComfyUI workflow, and choosing a size and a length for a timeline.
 * Isomorphic: runs in the browser and in Node.
 * Contract: docs/app-spec/GENERATE.md.
 *
 *   describe(generate) → the description: { kind, prompt, … }
 *   cleanGenerate(raw) → GenerateBlock | null      checkGenerate(…) for validators
 *   generateKey(description, basis) → 20 hex digits
 *   generateState(clip) → 'standin' | 'ready' | 'stale' | ''
 *   generateJobLabel(generate) → what the job of a description is called
 *   cleanTake(made) → Take | null                   playingTake(generate)
 *   readPreset(json, id) → { preset, problems }
 *   presetKnobs(preset) → a parameter schema        resolveKnobs(preset, settings)
 *   planRequest(generate, { preset, revision, width, height, fps, seconds }) → GenerateRequest
 *   fillWorkflow(workflow, preset, values) → the workflow to queue
 *   chooseSize(limits, width, height)               chooseFrames(limits, seconds, fps)
 *   importWorkflow(workflow, { id, name }) → { preset, found, missing }
 *   generatedCredit({ kind, model, license }) → a clip's credit
 *
 * Shapes (`GenerateBlock`, `GenerateRequest`, `Made`, `Preset`) are the
 * JSDoc types of `./types.js`.
 * @module utils/generate
 */

/**
 * @typedef {import('./types.js').GenerateBlock} GenerateBlock
 * @typedef {import('./types.js').GenerateRequest} GenerateRequest
 * @typedef {import('./types.js').Made} Made
 * @typedef {import('./types.js').Preset} Preset
 * @typedef {import('./takes.js').Take} Take
 * @typedef {import('./size.js').Limits} Limits
 */

export {
  checkGenerate,
  cleanGenerate,
  describe,
  generateJobLabel,
  isGeneratedClip,
} from './block.js';
export { GENERATED_PROVIDER, generatedCredit, isGeneratedCredit } from './credit.js';
export { importWorkflow } from './import.js';
export {
  GENERATE_VERSION,
  KEY_LENGTH,
  KEY_PATTERN,
  basisText,
  cleanBasis,
  generateKey,
} from './key.js';
export { GENERATE_KINDS, KINDS, MAX_PROMPT, MAX_SEED, kindOf, newSeed } from './kinds.js';
export { KNOB_TYPES, knobValue, presetKnobs, resolveKnobs } from './knobs.js';
export { PRESET_BACKENDS, PRESET_ID, PRESET_INPUTS, readPreset, targetsOf } from './preset.js';
export { planRequest } from './request.js';
export { chooseFrames, chooseSize, cleanLimits } from './size.js';
export { generateState, needsCard, takeIsFor } from './state.js';
export { MAX_TAKES, cleanTake, cleanTakes, playingTake, takeDuration } from './takes.js';
export {
  fillWorkflow,
  isApiWorkflow,
  isEditorWorkflow,
  presetTargets,
  workflowProblems,
} from './workflow.js';
