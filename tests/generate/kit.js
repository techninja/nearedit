/**
 * Fixtures for the tests of generated clips: a sandbox with one registered
 * project, the stand-in ComfyUI and Ollama, the pretend generator program,
 * and what a test may leave behind — files and processes. Not a test file
 * itself.
 * @module tests/generate/kit
 */

import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateDir, planGenerated } from '../../src/api/generate/index.js';
import { createSandbox } from '../server/helpers.js';

export { call, serve } from '../server/helpers.js';
export { startComfyStub } from './comfyStub.js';
export { startOllamaStub } from './ollamaStub.js';

export const PROGRAM = fileURLToPath(new URL('./fakeGenerator.js', import.meta.url));
export const sleep = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));
/** The settings a test may have changed: all are cleared again by `reset`. */
const SETTINGS = ['COMFYUI_URL', 'OLLAMA_URL', 'OLLAMA_IMAGE_MODEL', 'GENERATE_COMMAND'];

/**
 * Wait until something is so.
 * @param {() => any} check
 * @param {number} [ms=10000]
 * @returns {Promise<any>} What `check` gave when it became truthy, or its last answer
 */
export async function until(check, ms = 10_000) {
  let found = await check();
  for (let waited = 0; !found && waited < ms; waited += 20) {
    await sleep(20);
    found = await check();
  }
  return found;
}

/**
 * A sandbox whose project is registered as `p1`, with nothing connected:
 * no ComfyUI, an Ollama address nobody listens on, no program.
 * @param {string} name
 * @returns {ReturnType<typeof createSandbox> & { made: string, reset: () => void }}
 *   `made`: where the project's generated files live
 */
export function generateSandbox(name) {
  const box = createSandbox(name);
  const registry = { p1: { path: box.project, name: 'Generated' } };
  writeFileSync(join(box.data, 'registry.json'), JSON.stringify(registry));
  const reset = () => {
    for (const setting of SETTINGS) delete process.env[setting];
    process.env.OLLAMA_URL = 'http://127.0.0.1:9';
  };
  reset();
  return { ...box, made: generateDir(box.project), reset };
}

/**
 * Make the pretend program the user's generator.
 * @param {string} [flags] - How it behaves: `--kinds image,video --delay 30 --fail`…
 * @returns {string} The `GENERATE_COMMAND` that was set
 */
export function useProgram(flags = '') {
  process.env.GENERATE_COMMAND = `"${process.execPath}" "${PROGRAM}" ${flags}`.trim();
  return process.env.GENERATE_COMMAND;
}

/**
 * Plan a request for the sandbox's project, as the route does.
 * @param {{ project: string }} box
 * @param {any} generate
 * @param {object} [more] - `width`, `height`, `fps`, `seconds`, `standin`
 * @returns {ReturnType<typeof planGenerated>}
 */
export const plan = (box, generate, more = {}) =>
  planGenerated({ folder: box.project, generate, ...more });

/**
 * @param {string} folder - A project folder
 * @returns {string[]} What is in its folder of generated files besides
 *   whole takes: a work folder, a file without its description, a
 *   description without its file. Sidecars of whole takes belong.
 */
export function debris(folder) {
  let names;
  try {
    names = readdirSync(generateDir(folder));
  } catch {
    return []; // nothing was ever generated here
  }
  const keys = names.map((name) => /^([0-9a-f]{20})\./.exec(name)?.[1]);
  return names.filter((name, i) => {
    const mine = names.filter((_other, j) => keys[j] === keys[i] && keys[i]);
    const described = mine.includes(`${keys[i]}.json`);
    const file = mine.some((other) => /\.(png|jpe?g|webp|mp4|webm|mov|wav)$/.test(other));
    return !keys[i] || !described || !file;
  });
}

/**
 * @param {string} file
 * @returns {{ width: number, height: number, frames: number, duration: number }} What FFprobe sees
 */
export function probeFile(file) {
  const args = ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json'];
  const { streams, format } = JSON.parse(
    execFileSync('ffprobe', [...args, file], { encoding: 'utf8' }),
  );
  const [video] = streams;
  const frames = Number(video.nb_read_frames || 1);
  return {
    width: video.width,
    height: video.height,
    frames,
    duration: Number(format.duration || 0),
  };
}

/**
 * @param {string} file - A picture
 * @returns {number[]} The colour of its first pixel: `[r, g, b]`
 */
export function firstPixel(file) {
  const one = ['-vf', 'crop=1:1:0:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'];
  return [...execFileSync('ffmpeg', ['-v', 'error', '-i', file, ...one]).subarray(0, 3)];
}
