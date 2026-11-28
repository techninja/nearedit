/**
 * `nearedit generate import` — turn a workflow exported from one's own
 * ComfyUI into a preset folder: `preset.json` with what was recognised,
 * the workflow beside it, and a plain account of what to review.
 * @module bin/lib/generateImport
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { PRESET_ID, importWorkflow, readPreset, workflowProblems } from '#utils/generate/index.js';
import { HEADER_FILE, presetDirs } from '../../src/api/generate/presets.js';
import { UsageError } from './args.js';
import { DocumentError, parseFile } from './document.js';

/** @typedef {import('./generateCommand.js').Io} Io */

/**
 * @param {string} file - The workflow's file name
 * @returns {string} An id made of it: `Wan 2.1 T2V (api).json` → `wan-2-1-t2v-api`
 */
export function idFromName(file) {
  const stem = basename(file).replace(/\.json$/i, '');
  const id = stem
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return id.slice(0, 64) || 'imported';
}

/**
 * @param {string} path - The workflow file
 * @param {Record<string, any>} values - `id`, `name`, `to`, `force`
 * @param {Io} io
 * @returns {Promise<number>} Exit code: 0 written, 1 not a workflow that can be imported
 * @throws {DocumentError} When the file cannot be read, or the preset is there already
 */
export async function importCommand(path, values, io) {
  const file = resolve(path);
  const id = values.id || idFromName(file);
  if (!PRESET_ID.test(id))
    throw new UsageError(`--id ${id}: lower-case letters, digits, - and _ only.`, 'generate');
  const workflow = parseFile(file);
  const { preset, found, missing } = importWorkflow(workflow, { id, name: values.name || id });
  if (!preset) {
    for (const line of missing) io.err(line);
    return 1;
  }
  const folder = join(values.to ? resolve(values.to) : presetDirs()[0].dir, id);
  if (existsSync(join(folder, HEADER_FILE)) && !values.force)
    throw new DocumentError(
      `There is a preset “${id}” already in ${folder} — use --force to replace it`,
    );
  try {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, HEADER_FILE), `${JSON.stringify(preset, null, 2)}\n`);
    writeFileSync(join(folder, preset.workflow), `${JSON.stringify(workflow, null, 2)}\n`);
  } catch (err) {
    throw new DocumentError(`Cannot write ${folder}: ${err.message}`);
  }
  io.err(`recognised in ${basename(file)}:`);
  for (const line of found) io.err(`  ${line}`);
  for (const [name, knob] of Object.entries(preset.knobs))
    io.err(`  knob ${name} (${knob.label}) = ${JSON.stringify(knob.default)}`);
  const frames = preset.limits.frames
    ? `, ${preset.limits.frames.max} frames at ${preset.limits.fps} fps`
    : '';
  io.err(
    `  a ${preset.kind} preset; ${preset.limits.sizes.map((size) => size.join('×')).join(', ')}${frames}`,
  );
  for (const line of missing) io.err(`not found: ${line}`);
  // What was written must be a header that holds up against its own workflow.
  const read = readPreset(preset, id);
  const wrong = [...read.problems, ...workflowProblems(read.preset, workflow)];
  for (const { path: at, message } of wrong) io.err(`problem: ${at} ${message}`);
  io.err('Review it: name the model and its licence ("model", "license"), check "limits",');
  io.err(`then run: nearedit generate check ${id}`);
  io.out(join(folder, HEADER_FILE));
  return wrong.length ? 1 : 0;
}
