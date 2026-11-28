/**
 * Any server that answers `POST /v1/audio/speech` — the interface OpenAI
 * documents: `{ model, input, voice, response_format, speed }` in, the
 * sound out. The local ones speak it too (Kokoro-FastAPI, Speaches,
 * LocalAI …). The interface says nothing about when a word is heard: the
 * words are timed afterwards (`words.js`). Voices are listed by
 * `GET /v1/audio/voices` where a server has that (Kokoro-FastAPI); OpenAI's
 * own are the ones it documents.
 * Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/openai
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unreachable } from '../../generate/errors.js';
import { bearer, hostOf, openAiUrl, ping } from '../../intelligence/http.js';
import { HttpError } from '../../lib/httpErrors.js';
import { getSpeechSettings } from '../settings.js';
import { toWav } from '../sound.js';
import { unavailable } from './types.js';

/** @typedef {import('./types.js').Engine} Engine */
/** @typedef {import('./types.js').Voice} Voice */

const DEFAULT_BASE = 'https://api.openai.com';
const DEFAULT_MODEL = 'tts-1';
/** The voices OpenAI documents for `/v1/audio/speech`. */
const OPENAI_VOICES = ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'onyx', 'nova'].concat([
  'sage',
  'shimmer',
  'verse',
]);
const UNSET =
  'Set SPEECH_URL to a server that answers /v1/audio/speech (or SPEECH_API_KEY for api.openai.com)';

/** @returns {{ base: string, model: string, apiKey: string, set: boolean }} */
function connection() {
  const { url, apiKey, model } = getSpeechSettings();
  // SPEECH_MODEL is the built-in engine's file when it is an .onnx path.
  const named = model.trim() && !/\.onnx$/i.test(model.trim()) ? model.trim() : DEFAULT_MODEL;
  return { base: url || DEFAULT_BASE, model: named, apiKey, set: Boolean(url || apiKey) };
}

/**
 * @param {any} body - What `GET /v1/audio/voices` answered
 * @returns {Voice[]} The voices it lists: names, or objects with an `id`
 */
export function listedVoices(body) {
  const list = Array.isArray(body?.voices) ? body.voices : Array.isArray(body) ? body : [];
  return list.flatMap((/** @type {any} */ one) => {
    const id = typeof one === 'string' ? one : one?.id || one?.voice_id || one?.name;
    if (typeof id !== 'string' || !id) return [];
    const language = typeof one?.language === 'string' ? one.language : '';
    return [{ id, name: typeof one?.name === 'string' ? one.name : id, language }];
  });
}

/**
 * @param {typeof fetch} [fetchFn] - Injectable, for tests
 * @returns {Engine}
 */
export function createOpenAiSpeech(fetchFn = (input, init) => fetch(input, init)) {
  return {
    id: 'openai',
    name: 'A speech server (/v1/audio/speech)',
    setting: 'SPEECH_URL',
    async state() {
      const { base, model, apiKey, set } = connection();
      if (!set) return unavailable(UNSET);
      const headers = bearer(apiKey);
      const [models, voices] = await Promise.all([
        ping(fetchFn, openAiUrl(base, '/models'), { headers, timeout: 3000 }),
        ping(fetchFn, openAiUrl(base, '/audio/voices'), { headers, timeout: 3000 }),
      ]);
      // A server without a model list (404) is still a server that answered.
      if (!models.ok && models.status !== 404 && !voices.ok)
        return unavailable(
          `The speech server at ${hostOf(base)} does not answer: ${models.detail}`,
        );
      const listed = voices.ok ? listedVoices(voices.body) : [];
      const own = hostOf(base) === hostOf(DEFAULT_BASE);
      const named = OPENAI_VOICES.map((id) => ({ id, name: id, language: '' }));
      return {
        ...{ available: true, reason: '', detail: `${model} at ${hostOf(base)}`, model },
        ...{ license: '', revision: `${hostOf(base)}/${model}`, timings: false },
        voices: listed.length ? listed : own ? named : [],
      };
    },
    async speak({ text, voice, speed }, { dir, signal, onProgress }) {
      const { base, model, apiKey, set } = connection();
      if (!set) throw new HttpError(503, UNSET);
      if (!voice)
        throw new HttpError(422, `The speech server at ${hostOf(base)} lists no voices: name one`, {
          fields: { 'generate.voice': 'A voice the server knows (SPEECH_VOICE sets a default)' },
        });
      onProgress?.(0.1, `Asking ${hostOf(base)} to speak`);
      const body = { model, input: text, voice, response_format: 'wav', speed };
      const headers = { 'Content-Type': 'application/json', ...bearer(apiKey) };
      const url = openAiUrl(base, '/audio/speech');
      let answer;
      try {
        answer = await fetchFn(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal,
        });
      } catch (err) {
        if (signal?.aborted) throw Object.assign(new Error('cancelled'), { killedBy: 'aborted' });
        throw unreachable('The speech server', url, err);
      }
      if (!answer.ok) {
        const said = (await answer.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
        const key = answer.status === 401 || answer.status === 403;
        throw new HttpError(
          key ? 503 : 502,
          `The speech server at ${hostOf(base)} refused (HTTP ${answer.status})` +
            (key ? ': check SPEECH_API_KEY' : ''),
          { detail: said },
        );
      }
      const raw = join(dir, 'answer.bin');
      writeFileSync(raw, Buffer.from(await answer.arrayBuffer()));
      const file = await toWav(raw, join(dir, 'said.wav'), { signal, what: 'The speech server' });
      return { file, words: null, model: `${model} — ${voice}` };
    },
  };
}

/** The engine with the real `fetch`. */
export const openai = createOpenAiSpeech();
