/**
 * A stand-in for the server in tests of the generated clips' interface:
 * what it answers about its generators — with nothing connected, and with
 * a ComfyUI and a speech engine — and the routes a test hands to
 * `fakeFetch` / `mockApi`. Not part of the runtime API — import it from
 * tests (through `./testkit.js`).
 * @module utils/generateUi/testServer
 */

import { cardFor } from '#utils/generate/testkit.js';

const NO_COMFY =
  'Set COMFYUI_URL to where your ComfyUI listens — for example http://127.0.0.1:8188';
const KNOBS = {
  steps: { type: 'number', default: 25, label: 'Steps', min: 1, max: 60, step: 1 },
  sampler: { type: 'select', default: 'euler', label: 'Sampler', options: ['euler', 'ddim'] },
};

/**
 * A preset as `GET /generate/status` lists it.
 * @param {string} id
 * @param {'image'|'video'} kind
 * @param {boolean} available
 * @param {Record<string, any>} [over]
 * @returns {Record<string, any>}
 */
export function presetRow(id, kind, available, over = {}) {
  const video = kind === 'video';
  return {
    ...{ id, name: id === 'still' ? 'Still picture' : `Wan ${id}`, kind, backend: 'comfyui' },
    ...{ available, reason: available ? '' : NO_COMFY, revision: 'r1', origin: 'shipped' },
    limits: { maxSeconds: video ? 3 : 0 },
    knobs: KNOBS,
    inputs: ['prompt', 'negative', 'seed', 'width', 'height', ...(video ? ['frames', 'fps'] : [])],
    ...{ model: 'Test Diffusion 1', license: 'OpenRAIL', requires: [], note: '', problems: [] },
    ...over,
  };
}

/**
 * What `GET /generate/status` answers.
 * @param {boolean} on - A ComfyUI is connected, with a still, a video and
 *   an image-to-video preset
 * @returns {Record<string, any>}
 */
export function statusAnswer(on) {
  const backend = (/** @type {string} */ id, /** @type {string} */ name, more = {}) => ({
    ...{ id, name, setting: '', available: false, reason: '', detail: '', makes: [] },
    ...more,
  });
  const start = { inputs: ['prompt', 'seed', 'width', 'height', 'frames', 'fps', 'start'] };
  return {
    backends: [
      backend('standin', 'Stand-in card', { available: true, makes: ['image', 'video'] }),
      backend(
        'comfyui',
        'ComfyUI',
        on
          ? { available: true, detail: 'ComfyUI 0.3 — a test card', makes: ['image', 'video'] }
          : { reason: NO_COMFY },
      ),
      backend('ollama', 'Ollama', { reason: 'Ollama does not answer at http://127.0.0.1:11434' }),
    ],
    presets: [
      presetRow('still', 'image', on),
      ...(on ? [presetRow('t2v', 'video', true), presetRow('i2v', 'video', true, start)] : []),
    ],
    defaults: { image: on ? 'still' : '', video: on ? 't2v' : '' },
  };
}

/** The voices of the test engine. */
export const VOICES = [
  { id: 'af_heart', name: 'Heart', language: 'en-US' },
  { id: 'bm_george', name: 'George', language: 'en-GB' },
];

/**
 * Routes of a server, for `fakeFetch` / `mockApi`.
 * @param {{ comfy?: boolean, speech?: boolean|'missing' }} [has] - `speech:
 *   'missing'`: the server does not know the narration routes at all
 * @returns {Record<string, any>}
 */
export function serverRoutes({ comfy = false, speech = false } = {}) {
  const reason = 'No model at /data/models/kokoro: run npm run install-speech';
  return {
    'GET /api/generate/status': () => statusAnswer(comfy),
    ...(speech !== 'missing' && {
      'GET /api/speech/status': {
        ...{ available: Boolean(speech), engine: speech ? 'kokoro' : '', voice: 'af_heart' },
        reason: speech ? '' : `No speech engine is ready. ${reason}`,
        engines: [
          {
            ...{ id: 'kokoro', name: 'Kokoro (built in)', available: Boolean(speech) },
            ...{
              reason: speech ? '' : reason,
              detail: speech ? 'Kokoro v1.0 on the processor' : '',
            },
          },
        ],
      },
      'GET /api/speech/voices': { voices: speech ? VOICES : [], default: speech ? 'af_heart' : '' },
    }),
    'GET /api/jobs': { data: [] },
    'POST /api/generate/standin': (/** @type {any} */ body) =>
      cardFor(body.generate, {
        ...{ clipId: body.clipId || '', kind: body.generate.kind },
        ...(body.generate.kind === 'speech' && speechCard(body)),
      }),
  };
}

/**
 * The stand-in of narration: silence as long as the text is estimated to
 * take — here to the whole frame, so that a clip shows all of it.
 * @param {any} body - Of `POST /generate/standin`
 * @returns {Record<string, any>}
 */
function speechCard(body) {
  const { key } = cardFor(body.generate);
  const duration = Math.round(body.seconds * body.fps) / body.fps;
  return { ...{ file: `/p/.nearedit/generate/${key}.wav`, width: 0, height: 0 }, duration };
}

export { NO_COMFY };
