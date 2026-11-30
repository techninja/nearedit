/**
 * Remote media fetch job: download a URL into the project's
 * .nearedit/remote/ folder, verify it, and update every matching clip in
 * every adaptation's EDL.
 * Contract: docs/app-spec/STARTERS.md § Server: fetch route and job.
 * @module api/remote/fetch
 */

import { createHash } from 'node:crypto';
import { createWriteStream, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { getConfig } from '../lib/config.js';
import { requireProject, saveProject } from '../projects/store.js';
import { setRemoteFetched } from '#utils/edl/remoteClips.js';
import { checkRemoteUrl } from './gate.js';

/**
 * Derive a local filename from a URL: sha256 of the URL + extension from
 * Content-Type or the URL path.
 * @param {string} url
 * @param {string} contentType
 * @returns {string} filename only, no directory
 */
function localName(url, contentType) {
  const hash = createHash('sha256').update(url).digest('hex').slice(0, 16);
  const fromType = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'audio/mpeg': '.mp3',
    'audio/wav': '.wav',
  }[contentType.split(';')[0].trim()];
  const fromUrl = extname(new URL(url).pathname).slice(0, 5) || '';
  return `${hash}${fromType || fromUrl || '.bin'}`;
}

/**
 * @param {{ projectId: string, url: string, sha256?: string, size?: number,
 *   allow?: string }} params
 * @param {import('../lib/jobs.js').JobContext} ctx
 * @returns {Promise<{ file: string, url: string, sha256: string, size: number, cached: boolean }>}
 */
export async function fetchRemote(params, ctx) {
  const { projectId, url, sha256, size } = params;
  const allow = params.allow ?? getConfig().remoteMediaAllow;

  const gate = checkRemoteUrl(url, allow);
  if (!gate.ok) throw new Error(`Remote media refused: ${gate.reason}`);

  const { project, dir } = requireProject(projectId);
  const remoteDir = join(dir, '.nearedit', 'remote');
  mkdirSync(remoteDir, { recursive: true });

  ctx.log(`Fetching ${url}`);
  const res = await fetch(url, { signal: ctx.signal });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);

  const contentType = res.headers.get('content-type') || '';
  const filename = localName(url, contentType);
  const dest = join(remoteDir, filename);

  const hash = createHash('sha256');
  let bytes = 0;
  const total = size || Number(res.headers.get('content-length')) || 0;

  const out = createWriteStream(dest);
  await pipeline(
    res.body,
    async function* (source) {
      for await (const chunk of source) {
        hash.update(chunk);
        bytes += chunk.length;
        if (total) ctx.progress((bytes / total) * 90);
        yield chunk;
      }
    },
    out,
  );

  const digest = hash.digest('hex');
  if (sha256 && digest !== sha256) {
    throw new Error(`sha256 mismatch for ${url}: expected ${sha256}, got ${digest}`);
  }

  ctx.progress(95, 'Updating timeline');

  // Update every adaptation's EDL in-place.
  const adaptations = Array.isArray(project.adaptations) ? project.adaptations : [];
  for (const adaptation of adaptations) {
    if (!adaptation.edl) continue;
    adaptation.edl = setRemoteFetched(adaptation.edl, url, dest);
  }
  saveProject(projectId, project);

  return { file: dest, url, sha256: digest, size: bytes, cached: false };
}
