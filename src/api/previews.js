/**
 * Preview routes: filmstrip thumbnails, single frames and waveform peaks.
 * Contract: docs/app-spec/API.md § Media. Generation lives in ./previews/.
 * @module api/previews
 */

import { statSync } from 'node:fs';
import { Router } from 'express';
import { errorHandler } from './lib/httpErrors.js';
import { intParam, numberParam } from './lib/params.js';
import { sendFile } from './lib/sendFile.js';
import { requireMediaFile } from './media/guards.js';
import { requireProject } from './projects/store.js';
import { readCompositionEdl } from './projects/compositions.js';
import { FRAME_LIMITS, frameEtag, frameJpeg } from './previews/frame.js';
import { THUMB_LIMITS, filmstrip } from './previews/thumbnail.js';
import { requestWaveform } from './previews/waveform.js';
import { renderEntityFrame } from './previews/entity.js';
import { findClip } from '#utils/edl/query.js';
import { findAdaptation } from './projects/adaptations.js';

export const previewsRouter = Router();

/** GET /api/previews/thumbnail?path=&cols=10&height=90 — JPEG filmstrip of `cols` frames */
previewsRouter.get('/previews/thumbnail', requireMediaFile(), async (req, res) => {
  const cols = intParam(req.query.cols, 10, THUMB_LIMITS.cols[0], THUMB_LIMITS.cols[1]);
  const height = intParam(req.query.height, 90, THUMB_LIMITS.height[0], THUMB_LIMITS.height[1]);
  const file = await filmstrip(res.locals.mediaPath, res.locals.mediaStat, { cols, height });
  sendFile(res, file, { type: 'image/jpeg' });
});

/** GET /api/previews/frame?path=&time=&height= — one JPEG frame */
previewsRouter.get('/previews/frame', requireMediaFile(), async (req, res) => {
  const [min, max] = FRAME_LIMITS.height;
  const opts = {
    time: numberParam(req.query.time, 0, 0, Number.MAX_SAFE_INTEGER),
    height: intParam(req.query.height, FRAME_LIMITS.defaultHeight, min, max),
  };
  res.set('ETag', frameEtag(res.locals.mediaPath, res.locals.mediaStat, opts));
  res.set('Cache-Control', 'private, no-cache');
  if (req.fresh) return res.status(304).end();
  const jpeg = await frameJpeg(res.locals.mediaPath, res.locals.mediaStat, opts);
  res.type('image/jpeg').send(jpeg);
});

/**
 * GET /api/previews/waveform?path= — 200 `{ peaks, samples, duration, peaksPerSecond }`
 * when cached, 202 `{ status: 'generating', jobId }` while a waveform job runs.
 */
previewsRouter.get('/previews/waveform', requireMediaFile(), async (req, res) => {
  const result = await requestWaveform(res.locals.mediaPath, res.locals.mediaStat);
  if ('file' in result) return sendFile(res, result.file, { type: 'application/json' });
  if ('data' in result) return res.json(result.data);
  res.status(202).json({ status: 'generating', jobId: result.jobId });
});

/** GET /api/previews/composition-thumbnail?projectId=&compositionId=&cols=1&height=64
 *  Finds the first video clip in the composition and returns its thumbnail. */
previewsRouter.get('/previews/composition-thumbnail', async (req, res, next) => {
  try {
    const { project } = requireProject(String(req.query.projectId || ''));
    const saved = readCompositionEdl(project, String(req.query.compositionId || ''));
    const videoTrack = (saved.tracks || []).find((t) => t.type === 'video');
    const firstClip = (videoTrack?.clips || []).find((c) => c.sourceFile);
    if (!firstClip) return res.status(404).json({ error: 'No video clip in composition' });
    let stat;
    try {
      stat = statSync(firstClip.sourceFile);
    } catch {
      return res.status(404).json({ error: 'Source file not found' });
    }
    if (!stat.isFile()) return res.status(404).json({ error: 'Not a file' });
    const cols = intParam(req.query.cols, 1, THUMB_LIMITS.cols[0], THUMB_LIMITS.cols[1]);
    const height = intParam(req.query.height, 64, THUMB_LIMITS.height[0], THUMB_LIMITS.height[1]);
    const file = await filmstrip(firstClip.sourceFile, stat, { cols, height });
    sendFile(res, file, { type: 'image/jpeg' });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/previews/entity?projectId=&clipId=&time=&w=160&h=90
 * Render one clip in isolation at thumbnail resolution. Returns AVIF.
 * Writes to <project>/.cache/entities/ and serves from cache on repeat.
 */
previewsRouter.get('/previews/entity', async (req, res, next) => {
  try {
    const { project, dir } = requireProject(String(req.query.projectId || ''));
    const clipId = String(req.query.clipId || '');
    const time = numberParam(req.query.time, 0, 0, Number.MAX_SAFE_INTEGER);
    const w = intParam(req.query.w, 160, 16, 960);
    const h = intParam(req.query.h, 90, 16, 540);
    const adaptation = findAdaptation(project, String(req.query.adaptationId || ''));
    const found = findClip(adaptation.edl, clipId);
    if (!found) return res.status(404).json({ error: 'Clip not found' });
    const isComp = !!found.clip.composition?.compositionId;
    const file = await renderEntityFrame(
      dir,
      found.clip,
      found.track,
      project,
      time,
      w,
      h,
      isComp ? adaptation.edl : undefined,
    );
    sendFile(res, file, { type: 'image/avif' });
  } catch (err) {
    next(err);
  }
});

previewsRouter.use(errorHandler);
