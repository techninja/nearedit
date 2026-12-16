/**
 * Generated-clip routes — thin: what a request must look like is in
 * generate/request.js, the generators in generate/backends/, the work in
 * generate/make.js. Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate
 */

import { createHash } from 'node:crypto';
import { createWriteStream, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import { KEY_PATTERN, generateJobLabel } from '#utils/generate/index.js';
import { generateDir, readMeta } from './generate/files.js';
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
    const job = runJob(
      'generate',
      { projectId, key, kind, preset, backend, seed, clipId },
      { projectId, label: generateJobLabel(request.description), lane: 'generate' },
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

/** POST /api/generate/upload-start?projectId= — store a start image, return its server path */
generateRouter.post('/generate/upload-start', async (req, res) => {
  try {
    const folder = getProjectDir(stringParam(req.query.projectId));
    if (!folder) throw new HttpError(404, 'Project not found');
    const ct = req.headers['content-type'] || '';
    const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
    const dir = generateDir(folder);
    mkdirSync(dir, { recursive: true });
    const hash = createHash('sha256');
    const part = join(dir, `.start-upload-${Date.now()}.part`);
    try {
      await pipeline(
        req,
        async function* (source) {
          for await (const chunk of source) {
            hash.update(chunk);
            yield chunk;
          }
        },
        createWriteStream(part),
      );
      const digest = hash.digest('hex').slice(0, 20);
      const dest = join(dir, `start-${digest}.${ext}`);
      renameSync(part, dest);
      res.json({ path: dest });
    } catch (err) {
      rmSync(part, { force: true });
      throw err;
    }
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
