/**
 * Generated clips on the server: a description is planned into a request
 * with a key, run on a generator the user runs themselves, and kept as
 * `<folder>/.nearedit/generate/<key>.<ext>` with `<key>.json` beside it.
 * Contract: docs/app-spec/GENERATE.md.
 *
 *   planGenerated({ folder, generate, width, height, fps, seconds, standin? })
 *     → { folder, request, loaded, backend, clipId }
 *   makeGenerated({ ...planned, signal?, onProgress? })
 *     → { file, key, kind, width, height, duration, seed, backend, preset, cached,
 *         standIn, basis, model, license, note, clipId }
 *   readMade(folder, key) → the same for a file that exists, or null
 *   generateStatus({ fresh? }) → { backends, presets, defaults }
 *   listPresets() / loadPreset(id) → the preset store
 *
 * @module api/generate
 */

export { availability } from './availability.js';
export { BACKENDS, backendOf } from './backends/index.js';
export { candidates, chooseGenerator } from './choose.js';
export { aborted, isAborted } from './errors.js';
export { META_VERSION, findMade, generateDir, metaPath, readMade, readMeta } from './files.js';
export { runGenerate } from './job.js';
export { MAKERS } from './kinds.js';
export { makeGenerated } from './make.js';
export { HEADER_FILE, SHIPPED_DIR, listPresets, loadPreset, presetDirs } from './presets.js';
export { parseGenerateRequest, planGenerated } from './request.js';
export { generateStatus } from './status.js';
