/**
 * Composition create/update mutations. Pure logic; caller persists the project.
 * @module api/projects/compositionMutations
 */

import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { writeJsonAtomic } from '../lib/registry.js';
import { isInside } from '../lib/paths.js';
import { HttpError } from '../lib/httpErrors.js';
import { parseSize } from './adaptationFields.js';
import { emptyEdl } from './adaptations.js';
import { fromSavedDocument, toSavedDocument } from '#utils/edl/savedDocument.js';

const MAX_NAME = 200;
const KNOWN_KINDS = /** @type {const} */ (['beat_swap', 'n_up', 'reaction']);

/** @param {string} name @returns {string} */
function slug(name) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'composition'
  );
}

/** @param {string} dir @param {string} name @returns {string} */
function compositionPath(dir, name) {
  const base = join(dir, '.nearedit', 'compositions');
  let candidate = join(base, `${slug(name)}.json`);
  let n = 1;
  while (existsSync(candidate)) candidate = join(base, `${slug(name)}-${++n}.json`);
  return candidate;
}

/**
 * @param {any} input
 * @returns {{ name?: string, resolution?: string, fps?: number, kind?: string|null, params?: Record<string,any>|null }}
 */
export function cleanFields(input) {
  const body = input && typeof input === 'object' ? input : {};
  const clean = {};
  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > MAX_NAME) throw new HttpError(422, 'name is required');
    clean.name = name;
  }
  if (body.resolution !== undefined) {
    if (!parseSize(body.resolution)) throw new HttpError(422, 'Invalid resolution');
    clean.resolution = body.resolution;
  }
  if (body.fps !== undefined) {
    if (!Number.isFinite(body.fps) || body.fps < 1 || body.fps > 240)
      throw new HttpError(422, 'fps must be 1–240');
    clean.fps = body.fps;
  }
  if (body.kind !== undefined) {
    if (body.kind !== null && !KNOWN_KINDS.includes(body.kind))
      throw new HttpError(422, `kind must be one of: ${KNOWN_KINDS.join(', ')}`);
    clean.kind = body.kind ?? null;
  }
  if (body.params !== undefined) {
    clean.params =
      body.params && typeof body.params === 'object' && !Array.isArray(body.params)
        ? body.params
        : null;
  }
  if (body.internal !== undefined) clean.internal = Boolean(body.internal);
  return clean;
}

/** @param {any} project @param {string} dir @param {any} body @returns {any} */
export function addComposition(project, dir, body) {
  const {
    name,
    resolution = '1920x1080',
    fps = 30,
    kind = null,
    params = null,
    internal = false,
  } = cleanFields({ name: '', ...body });
  if (!name) throw new HttpError(422, 'name is required');
  const path = compositionPath(dir, name);
  if (!isInside(dir, path)) throw new HttpError(403, 'Path outside project folder');
  const now = new Date().toISOString();
  const entry = {
    id: `comp_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
    name,
    path,
    resolution,
    fps,
    ...(kind && { kind }),
    ...(params && { params }),
    ...(internal && { internal: true }),
    createdAt: now,
    updatedAt: now,
  };
  writeJsonAtomic(path, toSavedDocument(fromSavedDocument(emptyEdl(resolution, fps)).edl));
  (project.compositions ||= []).push(entry);
  return entry;
}

/** @param {any} project @param {string} compositionId @param {any} body @returns {any} */
export function patchComposition(project, compositionId, body) {
  const entry = (project.compositions || []).find((c) => c.id === compositionId);
  if (!entry) throw new HttpError(404, 'Composition not found');
  const changes = cleanFields(body);
  if ('kind' in changes) {
    if (changes.kind) entry.kind = changes.kind;
    else delete entry.kind;
  }
  if ('params' in changes) {
    if (changes.params) entry.params = changes.params;
    else delete entry.params;
  }
  const { kind: _k, params: _p, ...rest } = changes;
  Object.assign(entry, rest, { updatedAt: new Date().toISOString() });
  return entry;
}
