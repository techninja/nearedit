/**
 * Fixtures for tests of the generated clips' interface: what a server
 * answers about its generators — with nothing connected, and with a
 * ComfyUI and a speech engine — and a stand-in for the generator that
 * answers when the test says so. Not part of the runtime API — import it
 * from tests.
 * @module utils/generateUi/testkit
 */

import { cardFor, madeFor } from '#utils/generate/testkit.js';
import { NO_NARRATION } from './connected.js';

/** @typedef {import('./needs.js').Need} Need */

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
  { id: 'af_heart', name: 'Heart', language: 'American English' },
  { id: 'bm_george', name: 'George', language: 'British English' },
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

export { NO_COMFY, NO_NARRATION, cardFor, madeFor };

/**
 * @typedef {Object} FakeCall - One request the lifecycle made
 * @property {Need} need
 * @property {AbortSignal} signal
 * @property {(patch: Record<string, any>) => void} progress - Report progress
 * @property {(over?: Record<string, any>) => void} finish - The job completes
 * @property {(message: string) => void} fail - The job fails
 */

/**
 * A generator that takes requests and answers when told to. A request
 * whose signal fires is rejected with `Cancelled`, as the job client does.
 * @returns {{ calls: FakeCall[], cards: Need[], open: () => FakeCall[],
 *   make: import('./flight.js').LifecycleDeps['make'],
 *   card: import('./flight.js').LifecycleDeps['card'] }} `open()`: the
 *   requests not answered yet; `cards`: the stand-ins asked for
 */
export function fakeGenerator() {
  /** @type {FakeCall[]} */
  const calls = [];
  /** @type {Need[]} */
  const cards = [];
  /** @type {Set<FakeCall>} */
  const pending = new Set();
  return {
    calls,
    cards,
    open: () => [...pending],
    card: async (need) => {
      cards.push(need);
      return cardFor(need.generate, { clipId: need.clipId });
    },
    make: (need, { signal, onProgress }) =>
      new Promise((resolve, reject) => {
        /** @param {() => void} how */
        const settle = (how) => {
          pending.delete(call);
          how();
        };
        /** @type {FakeCall} */
        const call = {
          need,
          signal,
          progress: (patch) => onProgress(patch),
          finish: (over) =>
            settle(() => resolve(madeFor(need.generate, { clipId: need.clipId, ...over }))),
          fail: (message) => settle(() => reject(new Error(message))),
        };
        calls.push(call);
        pending.add(call);
        signal.addEventListener('abort', () => settle(() => reject(new Error('Cancelled'))));
      }),
  };
}
