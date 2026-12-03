/**
 * Compositions — reusable mini-timelines stored as EDL files on disk and
 * registered in project.json. Every function works on a project object in
 * memory; the caller persists it. EDL files are read and written directly.
 * @module api/projects/compositions
 */

import { existsSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '../lib/registry.js';
import { isInside } from '../lib/paths.js';
import { HttpError } from '../lib/httpErrors.js';
import { parseSize } from './adaptationFields.js';
import { emptyEdl } from './adaptations.js';
import { fromSavedDocument, toSavedDocument } from '#utils/edl/savedDocument.js';
import { validateEdl } from '#utils/edl/validate.js';
import { checkEdl } from './edlGuard.js';

const MAX_NAME = 200;

/** @param {any} project @param {string} compositionId @returns {any} @throws {HttpError} 404 */
export function findComposition(project, compositionId) {
  const found = (project.compositions || []).find((c) => c.id === compositionId);
  if (!found) throw new HttpError(404, 'Composition not found');
  return found;
}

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

const KNOWN_KINDS = /** @type {const} */ (['beat_swap', 'n_up', 'reaction']);

/**
 * @param {any} input
 * @returns {{ name?: string, resolution?: string, fps?: number,
 *   kind?: string|null, params?: Record<string,any>|null }}
 */
function cleanFields(input) {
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

/**
 * Add a new composition to the project and write its blank EDL file.
 * @param {any} project @param {string} dir @param {any} body
 * @returns {any}
 */
export function addComposition(project, dir, body) {
  const { name, resolution = '1920x1080', fps = 30, kind = null, params = null, internal = false } = cleanFields({ name: '', ...body });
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
  const edl = toSavedDocument(fromSavedDocument(emptyEdl(resolution, fps)).edl);
  writeJsonAtomic(path, edl);
  (project.compositions ||= []).push(entry);
  return entry;
}

/** @param {any} project @param {string} compositionId @param {any} body @returns {any} */
export function patchComposition(project, compositionId, body) {
  const entry = findComposition(project, compositionId);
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

/** @param {any} project @param {string} compositionId */
export function removeComposition(project, compositionId) {
  const entry = findComposition(project, compositionId);
  project.compositions = project.compositions.filter((c) => c !== entry);
  if (entry.path && existsSync(entry.path)) rmSync(entry.path, { force: true });
}

/** @param {any} project @param {string} compositionId @returns {any} */
export function readCompositionEdl(project, compositionId) {
  const entry = findComposition(project, compositionId);
  const stored = readJson(entry.path, null);
  const base = emptyEdl(entry.resolution, entry.fps);
  const doc = stored && typeof stored === 'object' ? { ...base, ...stored } : base;
  return toSavedDocument(fromSavedDocument(doc).edl);
}

/** @param {any} project @param {string} compositionId @param {unknown} doc */
export function replaceCompositionEdl(project, compositionId, doc) {
  const entry = findComposition(project, compositionId);
  const problems = checkEdl(doc);
  const where = Object.keys(problems);
  if (where.length) {
    throw new HttpError(422, 'Invalid EDL document', {
      detail: `${where[0]} ${problems[where[0]]}`,
      fields: problems,
    });
  }
  const base = emptyEdl(entry.resolution, entry.fps);
  const merged = { ...base, ...(doc && typeof doc === 'object' ? doc : {}) };
  const edl = toSavedDocument(fromSavedDocument(merged).edl);
  const check = validateEdl(edl);
  if (!check.valid) {
    const first = check.problems[0];
    throw new HttpError(422, 'Invalid EDL document', {
      detail: `${first.path} ${first.message}`,
      fields: Object.fromEntries(check.problems.map((p) => [p.path, p.message])),
    });
  }
  writeJsonAtomic(entry.path, edl);
  entry.updatedAt = new Date().toISOString();
  if (edl.resolution) entry.resolution = edl.resolution;
  if (edl.fps) entry.fps = edl.fps;
  return { ok: true, compositionId, updatedAt: entry.updatedAt };
}
