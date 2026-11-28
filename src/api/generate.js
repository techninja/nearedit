/**
 * Generated-clip routes — thin: what a request must look like is in
 * generate/request.js, the generators in generate/backends/, the work in
 * generate/make.js. Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate
 */

import { Router } from 'express';
import { KEY_PATTERN, KINDS } from '#utils/generate/index.js';
import { readMeta } from './generate/files.js';
import { runGenerate } from './generate/job.js';
import { makeGenerated } from './generate/make.js';
import { parseGenerateRequest } from './generate/request.js';
import { generateStatus } from './generate/status.js';
import { HttpError } from './lib/httpErrors.js';
import { runJob } from './lib/jobRunner.js';
import { stringParam } from './lib/params.js';
import { getProjectDir } from './lib/registry.js';

export const generateRouter = Router();

/**
 * Answer a failed request. What was expected keeps its status and says its
 * reason — also a 502 or a 503, which the shared handler would hide.
 * @param {import('express').Response} res
 * @param {any} err
 */
function fail(res, err) {
  if (!(err instanceof HttpError)) throw err;
  const { message: error, detail, fields } = err;
  res.status(err.status).json({ error, ...(detail && { detail }), ...(fields && { fields }) });
}

/** GET /api/generate/status — the generators, the presets, and what is missing */
generateRouter.get('/generate/status', async (req, res) => {
  res.json(await generateStatus({ fresh: req.query.fresh !== undefined }));
});

/** POST /api/generate — start generating the take of a description */
generateRouter.post('/generate', async (req, res) => {
  try {
    const planned = await parseGenerateRequest(req.body);
    const { projectId, request, clipId } = planned;
    const { key, kind, preset, backend, seed } = request;
    const words = String(request.description[KINDS[kind].words]).split('\n')[0].slice(0, 40);
    const job = runJob(
      'generate',
      { projectId, key, kind, preset, backend, seed, clipId },
      { projectId, label: `Generate ${KINDS[kind].label}: ${words}`, lane: 'generate' },
      (ctx) => runGenerate(planned, ctx),
    );
    res.status(202).json({ jobId: job.id, key, preset, backend });
  } catch (err) {
    fail(res, err);
  }
});

/** POST /api/generate/standin — the stand-in card of a description, at once */
generateRouter.post('/generate/standin', async (req, res) => {
  try {
    res.json(await makeGenerated(await parseGenerateRequest(req.body, { standin: true })));
  } catch (err) {
    fail(res, err);
  }
});

/** GET /api/generate/meta?projectId=&key= — what a generated file was made from */
generateRouter.get('/generate/meta', (req, res) => {
  const key = stringParam(req.query.key);
  if (!KEY_PATTERN.test(key)) throw new HttpError(400, 'key must be the key of a generated file');
  const folder = getProjectDir(stringParam(req.query.projectId));
  if (!folder) throw new HttpError(404, 'Project not found');
  const meta = readMeta(folder, key);
  if (!meta) throw new HttpError(404, 'No such generated file');
  res.json(meta);
});
