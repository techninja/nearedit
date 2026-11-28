/**
 * What `POST /generate` and `POST /generate/standin` accept: a registered
 * project, a description with something to make, the shape of the timeline
 * and the length of the clip. Everything wrong with a request is said
 * before a job exists; what comes out is a planned request with its key.
 * Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate/request
 */

import { statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { KINDS, describe, planRequest } from '#utils/generate/index.js';
import { isPlainObject } from '#utils/edl/jsonBag.js';
import { clipKind } from '#utils/edl/clipKind.js';
import { HttpError } from '../lib/httpErrors.js';
import { checkMediaPath } from '../lib/paths.js';
import { getProjectDir } from '../lib/registry.js';
import { BACKENDS } from './backends/index.js';
import { standinPreset } from './backends/standin.js';
import { chooseGenerator } from './choose.js';

/**
 * @typedef {Object} Planned
 * @property {string} folder - Where the file goes: `<folder>/.nearedit/generate/`
 * @property {import('#utils/generate/types.js').GenerateRequest} request
 * @property {import('./presets.js').Loaded} loaded
 * @property {import('./backends/types.js').Backend} backend
 * @property {string} clipId
 */

/** @type {(field: string, message: string) => HttpError} A 422 naming the field */
const invalid = (field, message) =>
  new HttpError(422, `Invalid ${field}`, { fields: { [field]: message } });

/** @type {(value: any, fallback: number, min: number, max: number, field: string) => number} */
function numberIn(value, fallback, min, max, field) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !(value >= min && value <= max))
    throw invalid(field, `A number from ${min} to ${max}`);
  return value;
}

/**
 * The start picture of a description: allowed, there, and a picture.
 * @param {string} start - As the description names it
 * @param {string} folder - What a relative path is relative to
 * @param {(path: string) => { ok: true, path: string } | { ok: false, status: number, error: string }} allow
 * @returns {{ start: string, startId: string }} `startId`: the file as it is now
 */
export function startPicture(start, folder, allow) {
  if (!start) return { start: '', startId: '' };
  const checked = allow(isAbsolute(start) ? start : resolve(folder, start));
  if (checked.ok === false)
    throw new HttpError(checked.status, `The start picture: ${checked.error}`, { detail: start });
  if (clipKind({ sourceFile: checked.path }) !== 'image')
    throw invalid('generate.start', 'A picture to begin from: PNG, JPEG or WebP');
  const { size, mtimeMs } = statSync(checked.path);
  return { start: checked.path, startId: `${size}-${Math.round(mtimeMs)}` };
}

/**
 * Plan what a description makes in a folder — for the routes, and for the
 * command line, which brings its own folder and its own rule for paths.
 * @param {Object} asked
 * @param {string} asked.folder
 * @param {any} asked.generate - A block or a description
 * @param {number} [asked.width] - Of the timeline (1280)
 * @param {number} [asked.height] - (720)
 * @param {number} [asked.fps] - (30)
 * @param {number} [asked.seconds] - The clip's length (5)
 * @param {boolean} [asked.standin] - Plan the stand-in card instead
 * @param {string} [asked.clipId]
 * @param {Parameters<typeof startPicture>[2]} [asked.allow] - Which paths may be read
 * @returns {Promise<Planned>}
 * @throws {HttpError} 422 for what cannot be made as asked, 503 when no
 *   generator that could make it is there
 */
export async function planGenerated(asked) {
  const { folder, standin = false, clipId = '' } = asked;
  if (!isPlainObject(asked.generate)) throw new HttpError(400, 'generate required');
  const description = describe(asked.generate);
  const kind = KINDS[description.kind];
  if (kind.media === 'audio')
    throw invalid('generate.kind', 'No speech engine is built into this NearEdit yet (SPEECH.md)');
  if (!description[kind.words] && !standin)
    throw invalid(`generate.${kind.words}`, 'Say what to make');
  const width = Math.round(numberIn(asked.width, 1280, 16, 16384, 'width'));
  const height = Math.round(numberIn(asked.height, 720, 16, 16384, 'height'));
  const fps = numberIn(asked.fps, 30, 1, 240, 'fps');
  const seconds = numberIn(asked.seconds, 5, 0.01, 600, 'seconds');
  const allow = asked.allow || ((path) => checkMediaPath(path));
  const picture = standin
    ? { start: '', startId: '' }
    : startPicture(description.start, folder, allow);
  const chosen = standin
    ? { loaded: standinPreset(), backend: BACKENDS.standin }
    : await chooseGenerator(description);
  const { loaded, backend } = chosen;
  const context = { preset: loaded.preset, revision: loaded.revision, backend: backend.id };
  const request = planRequest(description, { ...context, width, height, fps, seconds, ...picture });
  if (
    picture.start &&
    !standin &&
    !Object.hasOwn(loaded.preset.inputs, 'start') &&
    backend.id === 'comfyui'
  )
    request.notes.push(`“${loaded.preset.name}” takes no start picture: it was left out`);
  return { folder, request, loaded, backend, clipId };
}

/**
 * Validate the body of `POST /generate` (or `/generate/standin`).
 * @param {any} body - `{ projectId, generate, width, height, fps, seconds, clipId? }`
 * @param {{ standin?: boolean }} [options]
 * @returns {Promise<Planned & { projectId: string }>}
 * @throws {HttpError} 400 without a body, a project or a description; 404
 *   for an unknown project; and what `planGenerated` throws
 */
export async function parseGenerateRequest(body, { standin = false } = {}) {
  if (!isPlainObject(body)) throw new HttpError(400, 'JSON body required');
  if (typeof body.projectId !== 'string' || !body.projectId)
    throw new HttpError(400, 'projectId required');
  const folder = getProjectDir(body.projectId);
  if (!folder) throw new HttpError(404, 'Project not found');
  const clipId = typeof body.clipId === 'string' ? body.clipId.slice(0, 200) : '';
  const { generate, width, height, fps, seconds } = body;
  const planned = await planGenerated({
    ...{ folder, generate, width, height, fps, seconds, standin, clipId },
  });
  return { ...planned, projectId: body.projectId };
}
