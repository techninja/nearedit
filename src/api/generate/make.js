/**
 * One generated file, made at most once: a description that was already
 * made — its file and its description are on disk under its key — is
 * answered at once (`cached`); anything else is run on its generator in a
 * work folder of its own, checked, moved into place and described. A run
 * that fails or is cancelled leaves nothing behind.
 * Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate/make
 */

import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { KINDS, generatedCredit } from '#utils/generate/index.js';
import { probe } from '../lib/ffmpeg.js';
import { HttpError, isAccessDenied } from '../lib/httpErrors.js';
import { updateSidecar } from '../lib/sidecar.js';
import { aborted } from './errors.js';
import { extOf, generateDir, mediaOf, readMade, writeMeta } from './files.js';

/** @typedef {import('#utils/generate/types.js').Made} Made */

const WORK = '.work-';
/** A work folder this old belongs to a server that is gone. */
const STALE_MS = 6 * 60 * 60_000;

/**
 * Remove what a server that was killed outright left half-made.
 * @param {string} dir - A folder of generated files
 */
function sweepWork(dir) {
  for (const name of readdirSync(dir).filter((entry) => entry.startsWith(WORK))) {
    const path = join(dir, name);
    try {
      if (Date.now() - statSync(path).mtimeMs > STALE_MS)
        rmSync(path, { recursive: true, force: true });
    } catch (err) {
      console.warn(`[generate] cannot clean ${path}: ${err.message}`);
    }
  }
}

/**
 * Make sure what a generator wrote is what was asked for, and measure it.
 * @param {string} file
 * @param {string} kind
 * @param {boolean} standIn - A card stands in for any kind
 * @returns {Promise<{ width: number, height: number, duration: number }>}
 * @throws {HttpError} 502 when it is something else, or cannot be read
 */
async function measure(file, kind, standIn) {
  const media = mediaOf(extOf(file));
  const wanted = KINDS[kind].media;
  if (!media || (!standIn && media !== wanted)) {
    const made = {
      image: 'a picture',
      video: 'a video',
      audio: 'a sound file',
      '': 'a file of no known kind',
    };
    throw new HttpError(
      502,
      `The generator made ${made[media]} where ${KINDS[kind].label} was asked for`,
    );
  }
  const found = await probe(file);
  const seen = media === 'audio' ? found?.hasAudio : found?.hasVideo && found.width > 0;
  const lasts = media === 'image' || found?.duration > 0;
  if (!seen || !lasts) throw new HttpError(502, 'The generated file did not come out whole');
  const duration = media === 'image' ? 0 : Number(found.duration.toFixed(4));
  return { width: found.width || 0, height: found.height || 0, duration };
}

/**
 * The file of a request: the one on disk, or a new one.
 * @param {Object} options
 * @param {string} options.folder - The project folder (or a document's): the
 *   file is `<folder>/.nearedit/generate/<key>.<ext>`
 * @param {import('#utils/generate/types.js').GenerateRequest} options.request
 * @param {import('./presets.js').Loaded} options.loaded - The preset in use
 * @param {import('./backends/types.js').Backend} options.backend
 * @param {AbortSignal} [options.signal] - Stops the generator too
 * @param {(fraction: number, message?: string) => void} [options.onProgress]
 * @param {string} [options.clipId] - Handed back with the result
 * @returns {Promise<Made>}
 * @throws {Error} An `HttpError` with the reason, or an error with
 *   `killedBy: 'aborted'` when `signal` fired
 */
export async function makeGenerated({
  folder,
  request,
  loaded,
  backend,
  signal,
  onProgress,
  clipId = '',
}) {
  const stop = signal || new AbortController().signal;
  if (stop.aborted) throw aborted();
  const { key, kind, basis } = request;
  const known = readMade(folder, key);
  if (known) return { ...known, clipId };
  const dir = generateDir(folder);
  let work = '';
  let placed = '';
  try {
    mkdirSync(dir, { recursive: true });
    sweepWork(dir);
    work = mkdtempSync(join(dir, WORK));
    const context = { dir: work, signal: stop, onProgress: onProgress || (() => {}), loaded };
    const result = await backend.run(request, context);
    if (stop.aborted) throw aborted();
    const standIn = backend.id === 'standin';
    const size = await measure(result.file, kind, standIn);
    const file = join(dir, `${key}.${extOf(result.file)}`);
    renameSync(result.file, file);
    placed = file;
    const model = result.model ?? loaded.preset.model;
    const license = result.license ?? loaded.preset.license;
    const note = [...request.notes, result.note].filter(Boolean).join('. ');
    /** @type {Made} */
    const made = {
      ...{ file, key, kind, ...size, seed: request.seed, backend: backend.id },
      ...{ preset: standIn ? '' : request.preset, cached: false, standIn, basis },
      ...{ model: standIn ? '' : model, license: standIn ? '' : license, note, clipId },
    };
    writeMeta(folder, made, request);
    // Beside the file: where it is from, and what its generator knows about it.
    const credit = standIn ? null : generatedCredit({ kind, model, license });
    if (credit || result.sidecar)
      updateSidecar(file, { ...result.sidecar, ...(credit && { source: credit }) });
    return made;
  } catch (err) {
    // A file without its description is not a take: nothing stays.
    if (placed) rmSync(placed, { force: true });
    if (isAccessDenied(err))
      throw new HttpError(403, 'The project folder cannot be written', { detail: dir });
    throw stop.aborted ? aborted() : err;
  } finally {
    if (work) rmSync(work, { recursive: true, force: true });
  }
}
