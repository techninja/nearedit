/**
 * Asking an Ollama what it has: its version, its models, and which of them
 * generates images (`capabilities` holds `image`). Routes as Ollama's API
 * documents them: `/api/version`, `/api/tags`, `/api/show`.
 * @module api/generate/backends/ollamaModels
 */

import { HttpError } from '../../lib/httpErrors.js';
import { unreachable } from '../errors.js';

const ANSWER_MS = 5000;
/** Models asked about one by one, at most: a listing that names capabilities needs none. */
const MAX_SHOWN = 20;
const NONE =
  'has no model that generates images. Where Ollama supports it (0.14.3 to 0.32, macOS): ' +
  'ollama pull x/z-image-turbo';

/**
 * One call to Ollama.
 * @param {string} url - Its base address
 * @param {string} path
 * @param {{ body?: object, signal?: AbortSignal, raw?: boolean, ms?: number }} [how] - `raw`:
 *   the response itself, with no time limit — a generation takes as long as it takes
 * @returns {Promise<any>} The parsed answer, or the `Response` when `raw`
 */
export async function ollamaJson(url, path, { body, signal, raw = false, ms = ANSWER_MS } = {}) {
  const limits = [...(raw ? [] : [AbortSignal.timeout(ms)]), ...(signal ? [signal] : [])];
  const options = {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: limits.length ? AbortSignal.any(limits) : undefined,
  };
  const base = url.replace(/\/+$/, '');
  const res = await fetch(`${base}${path}`, options).catch((err) => {
    throw signal?.aborted ? err : unreachable('Ollama', base, err);
  });
  if (raw) return res;
  if (!res.ok) throw new HttpError(502, `Ollama answered ${res.status} to ${path}`);
  return res.json();
}

/** @param {any} model @returns {boolean} */
const makesImages = (model) =>
  Array.isArray(model?.capabilities) && model.capabilities.includes('image');

/**
 * The model to generate images with.
 * @param {string} url
 * @param {string} [chosen] - `OLLAMA_IMAGE_MODEL`: used as it is, when the Ollama has it
 * @returns {Promise<{ model: string, license: string, version: string, reason: string }>}
 *   `model` is '' when there is none, and `reason` says why
 * @throws {HttpError} When Ollama cannot be reached
 */
export async function imageModel(url, chosen = '') {
  const listed = await ollamaJson(url, '/api/tags');
  const models = Array.isArray(listed?.models) ? listed.models : [];
  const version = await ollamaJson(url, '/api/version').then(
    (answer) => String(answer?.version || ''),
    () => '', // an Ollama too old to say: the listing is what counts
  );
  const names = models.map((model) => String(model?.name || model?.model || '')).filter(Boolean);
  const none = { model: '', license: '', version };
  if (chosen && !names.some((name) => name === chosen || name === `${chosen}:latest`))
    return { ...none, reason: `Ollama has no model called ${chosen} (OLLAMA_IMAGE_MODEL)` };
  let model = chosen || String(models.find(makesImages)?.name || '');
  /** @type {any} */
  let shown = null;
  // An Ollama whose listing names no capabilities is asked model by model.
  const unsaid = models.filter((one) => !Array.isArray(one?.capabilities)).slice(0, MAX_SHOWN);
  for (const one of model ? [] : unsaid) {
    const details = await ollamaJson(url, '/api/show', { body: { model: one.name } });
    if (!makesImages(details)) continue;
    [model, shown] = [String(one.name), details];
    break;
  }
  if (!model)
    return { ...none, reason: `Ollama at ${url} ${NONE} (it lists ${names.length} models)` };
  shown ??= await ollamaJson(url, '/api/show', { body: { model } }).catch(() => null);
  const license = String(shown?.license || '')
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  return { model, license: (license || '').slice(0, 80), version, reason: '' };
}
