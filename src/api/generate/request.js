/**
 * What `POST /generate` and `POST /generate/standin` accept: a registered
 * project, a description with something to make, the shape of the timeline
 * and the length of the clip. Everything wrong with a request is said
 * before a job exists; what comes out is a planned request with its key.
 * Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate/request
 */

import { KINDS, describe, planRequest } from '#utils/generate/index.js';
import { isPlainObject } from '#utils/edl/jsonBag.js';
import { HttpError } from '../lib/httpErrors.js';
import { checkMediaPath } from '../lib/paths.js';
import { getProjectDir } from '../lib/registry.js';
import { MAKERS } from './kinds.js';
import { autoStartImage, startPicture } from './autoStart.js';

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
 * Plan what a description makes in a folder.
 * @param {{ folder: string, generate: any, width?: number, height?: number,
 *   fps?: number, seconds?: number, standin?: boolean, proxy?: boolean,
 *   clipId?: string, allow?: Parameters<typeof startPicture>[2] }} asked
 * @returns {Promise<Planned>}
 * @throws {HttpError} 422 for what cannot be made as asked, 503 when no
 *   generator that could make it is there
 */
export async function planGenerated(asked) {
  const { folder, standin = false, proxy = false, clipId = '' } = asked;
  if (!isPlainObject(asked.generate)) throw new HttpError(400, 'generate required');
  const description = describe(asked.generate);
  const kind = KINDS[description.kind];
  const maker = MAKERS[description.kind];
  if (!maker) throw invalid('generate.kind', `Nothing in this NearEdit makes ${kind.label} yet`);
  if (!description[kind.words] && !standin)
    throw invalid(`generate.${kind.words}`, 'Say what to make');
  const width = Math.round(numberIn(asked.width, 1280, 16, 16384, 'width'));
  const height = Math.round(numberIn(asked.height, 720, 16, 16384, 'height'));
  const fps = numberIn(asked.fps, 30, 1, 240, 'fps');
  const seconds = numberIn(asked.seconds, 5, 0.01, 600, 'seconds');
  const allow = asked.allow || ((path) => checkMediaPath(path));
  const { loaded, backend } = standin
    ? maker.standin(description)
    : await maker.choose(description);

  let resolvedStart = description.start || '';
  if (!standin && !resolvedStart && Object.hasOwn(loaded.preset.inputs ?? {}, 'start'))
    resolvedStart = await autoStartImage(description, { folder, fps });

  const picture = standin ? { start: '', startId: '' } : startPicture(resolvedStart, folder, allow);

  let useLoaded = loaded;
  let useDesc = description;
  if (proxy && !standin && loaded.preset.knobs?.steps) {
    const sizes = [...(loaded.preset.limits?.sizes ?? [])].sort(
      (a, b) => a[0] * a[1] - b[0] * b[1],
    );
    useLoaded = {
      ...loaded,
      preset: { ...loaded.preset, limits: { ...loaded.preset.limits, sizes: sizes.slice(0, 1) } },
    };
    useDesc = {
      ...description,
      settings: { ...description.settings, steps: loaded.preset.knobs.steps.min ?? 1 },
    };
  }

  const context = { preset: useLoaded.preset, revision: useLoaded.revision, backend: backend.id };
  const reqWidth = proxy ? (useLoaded.preset.limits?.sizes?.[0]?.[0] ?? width) : width;
  const reqHeight = proxy ? (useLoaded.preset.limits?.sizes?.[0]?.[1] ?? height) : height;
  const request = planRequest(useDesc, {
    ...context,
    width: reqWidth,
    height: reqHeight,
    fps,
    seconds,
    ...picture,
  });
  if (proxy) request.notes.push('Proxy: low-resolution preview');
  if (
    picture.start &&
    !standin &&
    !Object.hasOwn(loaded.preset.inputs, 'start') &&
    backend.id === 'comfyui'
  )
    request.notes.push(`"${loaded.preset.name}" takes no start picture: it was left out`);
  return { folder, request, loaded: useLoaded, backend, clipId };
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
  const proxy = body.proxy === true;
  return {
    ...(await planGenerated({
      folder,
      generate,
      width,
      height,
      fps,
      seconds,
      standin,
      proxy,
      clipId,
    })),
    projectId: body.projectId,
  };
}
