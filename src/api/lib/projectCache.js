/**
 * Per-project cache directories.
 *
 * Cache lives inside the project folder the user chose, not in `data/`:
 *   <project-folder>/.cache/previews/<adaptationId>.bin/.idx
 *   <project-folder>/.cache/entities/<clipId>_<hash>.avif
 *
 * On first open of a project that has entries in the legacy `data/previews/`
 * directory, those files are moved into the project's `.cache/previews/`.
 * @module api/lib/projectCache
 */

import { existsSync, renameSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { getConfig } from './config.js';

/** @param {string} projectFolder @returns {string} */
export function previewCacheDir(projectFolder) {
  return join(projectFolder, '.cache', 'previews');
}

/** @param {string} projectFolder @returns {string} */
export function entityCacheDir(projectFolder) {
  return join(projectFolder, '.cache', 'entities');
}

/**
 * Migrate legacy `data/previews/<safe>.bin/.idx` into the project cache dir.
 * Moves only files whose safe-name matches `adaptationId`.
 * @param {string} projectFolder
 * @param {string} adaptationId
 * @param {string} dest - Already-created destination directory
 */
async function migrateLegacy(projectFolder, adaptationId, dest) {
  const legacyDir = getConfig().previewsDir;
  if (!existsSync(legacyDir)) return;
  const safe = adaptationId.replace(/[^a-zA-Z0-9_-]/g, '_');
  for (const ext of ['.bin', '.idx']) {
    const src = join(legacyDir, `${safe}${ext}`);
    if (!existsSync(src)) continue;
    const dst = join(dest, `${safe}${ext}`);
    if (existsSync(dst)) continue;
    try {
      renameSync(src, dst);
    } catch {
      /* cross-device or in-use — leave it */
    }
  }
}

/**
 * Ensure the project's `.cache/previews/` directory exists, migrate legacy
 * files for this adaptation, and return the directory path.
 * @param {string} projectFolder
 * @param {string} adaptationId
 * @returns {Promise<string>} Absolute path to the previews cache directory
 */
export async function openPreviewCache(projectFolder, adaptationId) {
  const dir = previewCacheDir(projectFolder);
  await mkdir(dir, { recursive: true });
  await migrateLegacy(projectFolder, adaptationId, dir);
  return dir;
}

/**
 * Ensure the project's `.cache/entities/` directory exists and return it.
 * @param {string} projectFolder
 * @returns {Promise<string>} Absolute path to the entities cache directory
 */
export async function openEntityCache(projectFolder) {
  const dir = entityCacheDir(projectFolder);
  await mkdir(dir, { recursive: true });
  return dir;
}
