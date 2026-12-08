/**
 * Speech routes — thin: which engine speaks is in speech/choose.js, the
 * engines in speech/engines/, the sample in speech/sample.js. Narration
 * itself is generated through `POST /generate` like every generated clip.
 * Contract: docs/app-spec/SPEECH.md § Server.
 * @module api/speech
 */

import { Router } from 'express';
import { isPlainObject } from '#utils/edl/jsonBag.js';
import { HttpError } from './lib/httpErrors.js';
import { stringParam } from './lib/params.js';
import { sendFile } from './lib/sendFile.js';
import { voiceSample } from './speech/sample.js';
import { speechStatus, speechVoices } from './speech/status.js';

export const speechRouter = Router();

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

/** GET /api/speech/status — which engine speaks, or what is missing and how to get it */
speechRouter.get('/speech/status', async (req, res) => {
  res.json(await speechStatus({ fresh: req.query.fresh !== undefined }));
});

/** GET /api/speech/voices[?engine=] — the voices of the engine in use */
speechRouter.get('/speech/voices', async (req, res) => {
  try {
    res.json(await speechVoices(stringParam(req.query.engine)));
  } catch (err) {
    fail(res, err);
  }
});

/** POST /api/speech/sample { voice, engine?, speed? } — a short line in that voice: the sound itself */
speechRouter.post('/speech/sample', async (req, res) => {
  try {
    if (!isPlainObject(req.body)) throw new HttpError(400, 'JSON body required');
    const { voice, engine, speed } = req.body;
    for (const [name, value] of Object.entries({ voice, engine }))
      if (value !== undefined && typeof value !== 'string')
        throw new HttpError(422, `Invalid ${name}`, { fields: { [name]: 'A name' } });
    if (speed !== undefined && !(typeof speed === 'number' && speed >= 0.5 && speed <= 2))
      throw new HttpError(422, 'Invalid speed', { fields: { speed: 'A number from 0.5 to 2' } });
    const sample = await voiceSample({ voice, engine, speed });
    res.set({ 'X-Speech-Engine': sample.engine, 'X-Speech-Cached': sample.cached ? '1' : '0' });
    sendFile(res, sample.file, { type: 'audio/wav' });
  } catch (err) {
    fail(res, err);
  }
});
