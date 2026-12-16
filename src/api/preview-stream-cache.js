/**
 * Frame cache for the preview stream.
 *
 * Format:
 *   <previewsDir>/<adaptationId>.bin  — concatenated JPEG blobs
 *   <previewsDir>/<adaptationId>.idx  — JSON: { v, fps, width, height,
 *                                               frames: { [hash]: [offset, length] } }
 *
 * Keys are content-addressed hashes (see `frameHash`), not raw frame indices.
 * The same frame rendered from the same edit state always hits the same key.
 * When the edit changes (updatedAt bumps) the hashes change and old entries
 * become unreachable — they stay on disk until the files are deleted.
 *
 * Append-only during a session. No eviction yet.
 * Server-side only.
 * @module api/preview-stream-cache
 */

import { open, writeFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openPreviewCache } from './lib/projectCache.js';
import { frameHash, buildFrameVersionFn, cachedRanges } from './preview-stream-versions.js';

export { frameHash, buildFrameVersionFn };

const CACHE_VERSION = 1;

/** @param {string} dir @param {string} adaptationId @returns {{ binPath: string, idxPath: string }} */
function cachePaths(dir, adaptationId) {
  const safe = adaptationId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return { binPath: join(dir, `${safe}.bin`), idxPath: join(dir, `${safe}.idx`) };
}

/**
 * @typedef {{
 *   has(hash: string): boolean,
 *   read(hash: string): Promise<Buffer|null>,
 *   write(hash: string, jpeg: Buffer): Promise<void>,
 *   flush(): Promise<void>,
 *   countHashes(hashes: string[]): number,
 *   close(): Promise<void>,
 * }} FrameCache
 */

/**
 * Open (or create) the frame cache for one adaptation.
 * @param {string} projectFolder
 * @param {string} adaptationId
 * @param {number} fps
 * @param {number} width
 * @param {number} height
 * @returns {Promise<FrameCache>}
 */
export async function openCache(projectFolder, adaptationId, fps, width, height) {
  const dir = await openPreviewCache(projectFolder, adaptationId);
  const { binPath, idxPath } = cachePaths(dir, adaptationId);

  /** @type {{ v: number, fps: number, width: number, height: number, frames: Record<string, [number, number]> }} */
  let index = { v: CACHE_VERSION, fps, width, height, frames: {} };
  if (existsSync(idxPath)) {
    try {
      const loaded = JSON.parse(await readFile(idxPath, 'utf-8'));
      if (
        loaded.v === CACHE_VERSION &&
        loaded.fps === fps &&
        loaded.width === width &&
        loaded.height === height
      ) {
        index = loaded;
      }
    } catch {
      /* corrupt — start fresh */
    }
  }

  let writeOffset = 0;
  if (existsSync(binPath)) {
    try {
      writeOffset = (await stat(binPath)).size;
    } catch {
      /* empty */
    }
  }

  const writeFd = await open(binPath, 'a+');
  const readFd = await open(binPath, 'r');
  let dirty = false;

  return {
    has(hash) {
      return Object.prototype.hasOwnProperty.call(index.frames, hash);
    },

    async read(hash) {
      const entry = index.frames[hash];
      if (!entry) return null;
      const [offset, length] = entry;
      const buf = Buffer.allocUnsafe(length);
      const { bytesRead } = await readFd.read(buf, 0, length, offset);
      return bytesRead === length ? buf : null;
    },

    async write(hash, jpeg) {
      if (this.has(hash)) return;
      await writeFd.write(jpeg, 0, jpeg.length, writeOffset);
      index.frames[hash] = [writeOffset, jpeg.length];
      writeOffset += jpeg.length;
      dirty = true;
    },

    async flush() {
      if (!dirty) return;
      await writeFile(idxPath, JSON.stringify(index));
      dirty = false;
    },

    /** Count how many of the given hashes are already cached. */
    countHashes(hashes) {
      return hashes.filter((h) => this.has(h)).length;
    },

    cachedRanges(adaptationId, frameVersionFn, totalFrames, w, h) {
      return cachedRanges(this.has.bind(this), adaptationId, frameVersionFn, totalFrames, w, h);
    },

    async close() {
      await this.flush();
      await writeFd.close();
      await readFd.close();
    },
  };
}
