/**
 * Compositions — reusable mini-timelines stored as EDL files on disk and
 * registered in project.json. Every function works on a project object in
 * memory; the caller persists it. EDL files are read and written directly.
 * @module api/projects/compositions
 */

import { existsSync, rmSync } from 'node:fs';
import { readJson, writeJsonAtomic } from '../lib/registry.js';
import { HttpError } from '../lib/httpErrors.js';
import { emptyEdl } from './adaptations.js';
import { fromSavedDocument, toSavedDocument } from '#utils/edl/savedDocument.js';
import { validateEdl } from '#utils/edl/validate.js';
import { checkEdl } from './edlGuard.js';

export { addComposition, patchComposition } from './compositionMutations.js';

/** @param {any} project @param {string} compositionId @returns {any} @throws {HttpError} 404 */
export function findComposition(project, compositionId) {
  const found = (project.compositions || []).find((c) => c.id === compositionId);
  if (!found) throw new HttpError(404, 'Composition not found');
  return found;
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
