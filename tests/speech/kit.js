/**
 * Fixtures for the tests of narration: a sandbox with one registered
 * project and no engine connected, the pretend speech program, the pretend
 * worker as the Python of the built-in engine, the stand-in speech server,
 * and what a test may leave behind. Not a test file itself.
 * @module tests/speech/kit
 */

import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDir, planGenerated } from '../../src/api/generate/index.js';
import { createSandbox } from '../server/helpers.js';

export { debris, sleep, until } from '../generate/kit.js';
export { call, serve } from '../server/helpers.js';
export { WORD_SECONDS, startSpeechStub, toneWav } from './speechStub.js';

export const SPEAKER = fileURLToPath(new URL('./fakeSpeaker.js', import.meta.url));
const WORKER = fileURLToPath(new URL('./fakeWorker.js', import.meta.url));
/** Every setting a test may change: all are cleared again by `reset`. */
const SETTINGS = [
  ...['SPEECH_PROVIDER', 'SPEECH_PYTHON', 'SPEECH_MODEL', 'SPEECH_VOICES', 'SPEECH_VOICE'],
  ...['SPEECH_URL', 'SPEECH_API_KEY', 'SPEECH_COMMAND', 'SPEECH_THREADS', 'FAKE_SPEECH'],
  ...['TRANSCRIBE_URL', 'TRANSCRIBE_API_KEY', 'TRANSCRIBE_MODEL'],
];

/**
 * A sandbox whose project is registered as `p1`, with nothing that can
 * speak: no model, no server, no program — and nobody to listen.
 * @param {string} name
 * @returns {ReturnType<typeof createSandbox> & { made: string, reset: () => void }}
 *   `made`: where the project's generated files live
 */
export function speechSandbox(name) {
  const box = createSandbox(name);
  const registry = { p1: { path: box.project, name: 'Narrated' } };
  writeFileSync(join(box.data, 'registry.json'), JSON.stringify(registry));
  const reset = () => {
    for (const setting of SETTINGS) delete process.env[setting];
    // No voice of the machine's own, and no transcriber, unless a test says so.
    Object.assign(process.env, { SPEECH_PROVIDER: 'kokoro', TRANSCRIBE_PROVIDER: 'none' });
    process.env.SPEECH_PYTHON = join(box.root, 'no-python');
  };
  reset();
  return { ...box, made: generateDir(box.project), reset };
}

/**
 * Make the pretend program the user's speech program, and the engine in use.
 * @param {string} [flags] - How it behaves: `--timed --credit --fail --delay 30`…
 * @returns {string} The `SPEECH_COMMAND` that was set
 */
export function useSpeaker(flags = '') {
  process.env.SPEECH_PROVIDER = 'command';
  process.env.SPEECH_COMMAND = `"${process.execPath}" "${SPEAKER}" ${flags}`.trim();
  return process.env.SPEECH_COMMAND;
}

/**
 * Give the built-in engine a pretend Python and pretend model files, and
 * make it the engine in use.
 * @param {{ root: string, data: string }} box
 * @param {{ model?: string|null, voices?: boolean }} [files] - `model`: what
 *   the model file holds (null: there is none); `voices: false`: no voices file
 * @returns {{ python: string, model: string, voices: string }}
 */
export function useWorker(box, { model = 'a model', voices = true } = {}) {
  const python = join(box.root, 'python');
  writeFileSync(python, `#!/usr/bin/env node\n${readFileSync(WORKER, 'utf8')}`);
  chmodSync(python, 0o755);
  const files = {
    model: join(box.root, 'kokoro-test.onnx'),
    voices: join(box.root, 'voices-test.bin'),
  };
  if (model !== null) writeFileSync(files.model, model);
  if (voices) writeFileSync(files.voices, 'voices');
  Object.assign(process.env, {
    ...{ SPEECH_PROVIDER: 'kokoro', SPEECH_PYTHON: python },
    ...{ SPEECH_MODEL: files.model, SPEECH_VOICES: files.voices },
  });
  return { python, ...files };
}

/**
 * Plan a request for the sandbox's project, as the route does.
 * @param {{ project: string }} box
 * @param {any} generate
 * @param {object} [more] - `standin`, `clipId`
 * @returns {ReturnType<typeof planGenerated>}
 */
export const plan = (box, generate, more = {}) =>
  planGenerated({ folder: box.project, generate, ...more });

/**
 * @param {string} file - A sound file's sidecar is `<file>.nearedit.json`
 * @returns {Record<string, any>}
 */
export const sidecarOf = (file) => JSON.parse(readFileSync(`${file}.nearedit.json`, 'utf8'));

/**
 * @returns {Promise<string>} An address nobody listens on: a port that was
 *   free a moment ago
 */
export async function deadUrl() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  await new Promise((resolve) => server.close(() => resolve(null)));
  return `http://127.0.0.1:${port}`;
}

/**
 * Run something as on a machine that has no voice of its own: with nothing
 * on the `PATH`, neither `say` nor `espeak-ng` nor PowerShell is found.
 * (Programs named by their full path still start.)
 * @template T
 * @param {{ root: string }} box
 * @param {() => Promise<T>} run
 * @returns {Promise<T>}
 */
export async function withoutPrograms(box, run) {
  const kept = process.env.PATH;
  process.env.PATH = join(box.root, 'no-programs');
  try {
    return await run();
  } finally {
    process.env.PATH = kept;
  }
}
