/**
 * Remote media routes: fetch a URL into a project and check its status.
 * Contract: docs/app-spec/STARTERS.md § Server: fetch route and job.
 * @module api/remote
 */

import { Router } from 'express';
import { errorHandler, HttpError } from '../lib/httpErrors.js';
import { runJob } from '../lib/jobRunner.js';
import { requireProject } from '../projects/store.js';
import { fetchRemote } from './fetch.js';

export const remoteRouter = Router();

/** POST /remote/fetch — `{ projectId, url, sha256?, size? }` → 202 { jobId } */
remoteRouter.post('/remote/fetch', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (typeof body.projectId !== 'string' || !body.projectId) {
    throw new HttpError(422, 'projectId is required');
  }
  if (typeof body.url !== 'string' || !body.url.startsWith('http')) {
    throw new HttpError(422, 'url must be an http/https URL');
  }
  requireProject(body.projectId); // 404 if unknown
  const params = {
    projectId: body.projectId,
    url: body.url,
    ...(typeof body.sha256 === 'string' && { sha256: body.sha256 }),
    ...(typeof body.size === 'number' && { size: body.size }),
  };
  const job = runJob(
    'remote',
    params,
    { projectId: body.projectId, lane: 'remote', label: `Fetch ${new URL(body.url).hostname}` },
    (ctx) => fetchRemote(params, ctx),
  );
  res.status(202).json({ jobId: job.id });
});

/** GET /remote/status?projectId=&url= */
remoteRouter.get('/remote/status', (req, res) => {
  const { projectId, url } = req.query;
  if (typeof projectId !== 'string' || !projectId)
    throw new HttpError(422, 'projectId is required');
  if (typeof url !== 'string' || !url) throw new HttpError(422, 'url is required');
  const { project } = requireProject(projectId);
  const adaptations = Array.isArray(project.adaptations) ? project.adaptations : [];
  for (const adaptation of adaptations) {
    if (!adaptation.edl) continue;
    for (const track of adaptation.edl.tracks ?? []) {
      for (const clip of track.clips ?? []) {
        if (clip.remote?.url === url && clip.remote?.fetchedAt) {
          return res.json({ fetched: true, file: clip.sourceFile });
        }
      }
    }
  }
  res.json({ fetched: false });
});

remoteRouter.use(errorHandler);
