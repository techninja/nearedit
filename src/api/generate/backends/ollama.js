/**
 * The Ollama generator: stills, where the Ollama installed there generates
 * images. What is built on:
 *
 * - Ollama documented image generation as an experiment from 0.14.3 to
 *   0.32: `POST /api/generate` with `model`, `prompt`, `width`, `height`,
 *   `steps` (and the seed in `options.seed`), answering a stream of
 *   `{ completed, total }` lines and at last `{ image: <base64>, done }`.
 *   That is what `run` speaks.
 * - Since 0.33 the server answers such a request with 400 "image generation
 *   models are not currently supported", and the documentation no longer
 *   mentions it. `run` says so in plain words.
 * - Which model generates images is read from the `capabilities` of
 *   `/api/tags` and `/api/show` (`image`) — that value is in Ollama's
 *   source, not in its documentation's examples; `OLLAMA_IMAGE_MODEL`
 *   names one outright.
 *
 * No Ollama was reachable where this was written: tested against a
 * stand-in (`tests/generate/ollamaStub.js`). See GENERATE-SETUP.md.
 * @module api/generate/backends/ollama
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getConfig } from '../../lib/config.js';
import { HttpError } from '../../lib/httpErrors.js';
import { aborted, unreachable } from '../errors.js';
import { imageModel, ollamaJson } from './ollamaModels.js';

/** @typedef {import('./types.js').Backend} Backend */

const REFUSED =
  'This Ollama does not generate images: versions 0.14.3 to 0.32 did, as an experiment ' +
  '(on macOS), and later ones refuse it. Use ComfyUI, or a program of your own (GENERATE_COMMAND)';

/**
 * @param {Buffer} bytes
 * @returns {string} The extension of the picture they are; '' when they are none
 */
export function pictureExt(bytes) {
  if (bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
  const riff = bytes.subarray(0, 4).toString('latin1') === 'RIFF';
  return riff && bytes.subarray(8, 12).toString('latin1') === 'WEBP' ? 'webp' : '';
}

/**
 * Read a stream of JSON lines.
 * @param {ReadableStream<Uint8Array>} body
 * @param {(line: any) => void} each
 */
async function eachLine(body, each) {
  const decoder = new TextDecoder();
  let rest = '';
  for await (const chunk of /** @type {any} */ (body)) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');
    rest = lines.pop() || '';
    for (const line of lines.filter((text) => text.trim())) each(JSON.parse(line));
  }
  if (rest.trim()) each(JSON.parse(rest));
}

/** @type {Backend} */
export const ollama = {
  id: 'ollama',
  name: 'Ollama',
  setting: 'OLLAMA_URL',
  async available() {
    const { ollamaUrl: url, ollamaModel } = getConfig().generate;
    try {
      const found = await imageModel(url, ollamaModel);
      if (!found.model) return { available: false, reason: found.reason, detail: url, makes: [] };
      const detail = `Ollama${found.version ? ` ${found.version}` : ''} — ${found.model}`;
      const { model, license } = found;
      return { available: true, reason: '', detail, makes: ['image'], model, license };
    } catch (err) {
      return { available: false, reason: err.message, detail: url, makes: [] };
    }
  },
  async run(request, { dir, signal, onProgress, loaded }) {
    const url = getConfig().generate.ollamaUrl.replace(/\/+$/, '');
    const model = loaded.preset.model;
    const { prompt, width, height, seed, knobs } = request;
    const body = { model, prompt, width, height, options: { seed }, stream: true };
    if (knobs.steps > 0) Object.assign(body, { steps: knobs.steps });
    onProgress(0, `Asking ${model}`);
    let image = '';
    try {
      const res = await ollamaJson(url, '/api/generate', { body, signal, raw: true });
      if (!res.ok) {
        const said = (await res.json().catch(() => null))?.error || `status ${res.status}`;
        const refused = /not currently supported/i.test(said);
        throw new HttpError(refused ? 503 : 502, refused ? REFUSED : `Ollama: ${said}`);
      }
      await eachLine(res.body, (line) => {
        if (line.error) throw new HttpError(502, `Ollama: ${line.error}`);
        if (line.total > 0)
          onProgress(
            Math.min(0.99, line.completed / line.total),
            `Step ${line.completed} of ${line.total}`,
          );
        if (typeof line.image === 'string' && line.image) image = line.image;
      });
    } catch (err) {
      if (signal.aborted) throw aborted();
      throw err instanceof HttpError ? err : unreachable('Ollama', url, err);
    }
    const bytes = Buffer.from(image, 'base64');
    const ext = pictureExt(bytes);
    if (!ext) throw new HttpError(502, `Ollama finished without a picture (${model})`);
    const file = join(dir, `result.${ext}`);
    writeFileSync(file, bytes);
    const note = request.negative ? 'Ollama takes no negative prompt: it was left out' : '';
    return { file, model, license: loaded.preset.license, note };
  },
};
