/**
 * Auto-generate a still image to use as the start frame of a video clip
 * when the chosen preset requires one and none was supplied.
 * @module api/generate/autoStart
 */

import { statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { planRequest } from '#utils/generate/index.js';
import { clipKind } from '#utils/edl/clipKind.js';
import { HttpError } from '../lib/httpErrors.js';
import { makeGenerated } from './make.js';
import { MAKERS } from './kinds.js';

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
    throw new HttpError(422, 'Invalid generate.start', {
      fields: { 'generate.start': 'A picture to begin from: PNG, JPEG or WebP' },
    });
  const { size, mtimeMs } = statSync(checked.path);
  return { start: checked.path, startId: `${size}-${Math.round(mtimeMs)}` };
}

/**
 * @param {Record<string, any>} description
 * @param {{ folder: string, fps: number }} ctx
 * @returns {Promise<string>} Absolute path of the generated image, or `''`
 *   when no image generator is available
 */
export async function autoStartImage(description, { folder, fps }) {
  const { loaded, backend } = await MAKERS.image.choose({
    kind: 'image',
    prompt: description.prompt,
  });
  if (backend.id === 'standin') return '';
  const sizes = [...(loaded.preset.limits?.sizes ?? [])].sort((a, b) => a[0] * a[1] - b[0] * b[1]);
  const [w, h] = sizes[0] ?? [512, 512];
  const imgDesc = {
    kind: 'image',
    prompt: description.prompt,
    preset: loaded.preset.id,
    settings: { steps: loaded.preset.knobs?.steps?.min ?? 10 },
    seed: description.seed,
  };
  const request = planRequest(imgDesc, {
    preset: loaded.preset,
    revision: loaded.revision,
    backend: backend.id,
    width: w,
    height: h,
    fps,
    seconds: 0,
  });
  const made = await makeGenerated({ folder, request, loaded, backend });
  return made.file;
}
