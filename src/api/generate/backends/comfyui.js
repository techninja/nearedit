/**
 * The ComfyUI generator: whatever a preset's workflow makes — stills,
 * video, image-to-video. The workflow is filled from the request, queued
 * over ComfyUI's own interface, followed to its end, and the result
 * fetched; a start picture is uploaded first, and a cancelled job stops
 * the run in ComfyUI too. Tested against a stand-in server
 * (`tests/generate/comfyStub.js`) — see GENERATE-SETUP.md for a real one.
 * Contract: docs/app-spec/GENERATE.md § Generators.
 * @module api/generate/backends/comfyui
 */

import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import { fillWorkflow } from '#utils/generate/index.js';
import { getConfig } from '../../lib/config.js';
import { HttpError } from '../../lib/httpErrors.js';
import { aborted, isAborted } from '../errors.js';
import { extOf } from '../files.js';
import { ComfyRefusal, comfyClient } from './comfyui/client.js';
import { refusalMessage } from './comfyui/errors.js';
import { openWatch } from './comfyui/follow.js';
import { pickFile } from './comfyui/output.js';

/** @typedef {import('./types.js').Backend} Backend */

const UNSET = 'Set COMFYUI_URL to where your ComfyUI listens — for example http://127.0.0.1:8188';

/**
 * @param {any} stats - The answer of `/system_stats`
 * @returns {string} "ComfyUI 0.3.75 — NVIDIA GeForce RTX 4090, 24 GB"
 */
export function describeStats(stats) {
  const device = stats?.devices?.[0];
  const memory = device?.vram_total > 0 ? `, ${Math.round(device.vram_total / 2 ** 30)} GB` : '';
  const version = stats?.system?.comfyui_version ? ` ${stats.system.comfyui_version}` : '';
  return `ComfyUI${version}${device?.name ? ` — ${device.name}${memory}` : ''}`;
}

/**
 * What a credit names for a run: the preset's model — unless the person
 * put another checkpoint in, which is then named by its file.
 * @param {import('#utils/generate/types.js').Preset} preset
 * @param {Record<string, any>} knobs
 * @returns {{ model: string, license: string }}
 */
function madeBy(preset, knobs) {
  const knob = preset.knobs.checkpoint;
  if (!knob || knobs.checkpoint === knob.default || typeof knobs.checkpoint !== 'string')
    return { model: preset.model, license: preset.license };
  return { model: knobs.checkpoint.replace(/\.[a-z0-9]+$/i, ''), license: '' };
}

/** @type {Backend & { patience?: object }} */
export const comfyui = {
  id: 'comfyui',
  name: 'ComfyUI',
  setting: 'COMFYUI_URL',
  async available() {
    const url = getConfig().generate.comfyuiUrl;
    if (!url) return { available: false, reason: UNSET, detail: '', makes: [] };
    try {
      const stats = await comfyClient(url).stats();
      return {
        available: true,
        reason: '',
        detail: describeStats(stats),
        makes: ['image', 'video'],
      };
    } catch (err) {
      return { available: false, reason: err.message, detail: url, makes: [] };
    }
  },
  async run(request, { dir, signal, onProgress, loaded }) {
    const url = getConfig().generate.comfyuiUrl;
    if (!url) throw new HttpError(503, UNSET);
    const { preset, workflow } = loaded;
    const client = comfyClient(url);
    onProgress(0, 'Connecting to ComfyUI');
    const video = request.frames > 0;
    const start = request.start
      ? await client.upload(
          request.start,
          `nearedit-${request.key}${extname(request.start)}`,
          signal,
        )
      : '';
    const { prompt, negative, seed, width, height, knobs } = request;
    const graph = fillWorkflow(workflow, preset, {
      ...{ prompt, negative, seed, width, height, start, knobs },
      ...(video && { frames: request.frames, fps: request.fps }),
    });
    const clientId = randomUUID();
    const watch = await openWatch(client, clientId, signal, comfyui.patience);
    let promptId = '';
    try {
      promptId = await client.queue(graph, clientId, signal).catch((err) => {
        if (!(err instanceof ComfyRefusal)) throw err;
        throw new HttpError(422, refusalMessage(err.body, preset));
      });
      onProgress(0, 'Queued in ComfyUI');
      const classOf = (/** @type {string} */ node) => graph[node]?.class_type || `node ${node}`;
      // A node that samples in steps is where the time goes: it counts as twenty of the others.
      const heavy = (/** @type {any} */ node) => (typeof node.inputs.steps === 'number' ? 20 : 1);
      const weights = Object.fromEntries(Object.keys(graph).map((id) => [id, heavy(graph[id])]));
      await watch.follow(promptId, { weights, classOf, onProgress, signal });
      // The history is written a moment before the last message; be patient all the same.
      let entry = await client.history(promptId, signal);
      for (let tries = 0; !entry && tries < 10; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        entry = await client.history(promptId, signal);
      }
      const made = pickFile(entry, preset.output);
      onProgress(0.99, `Fetching ${made.filename}`);
      const file = join(dir, `result.${extOf(made.filename) || (video ? 'mp4' : 'png')}`);
      await client.fetchFile(made, file, signal);
      return { file, ...madeBy(preset, knobs) };
    } catch (err) {
      if (!signal.aborted && !isAborted(err)) throw err;
      // Cancelled here: stop it there too, so the graphics card is free again.
      if (promptId)
        await client.stop(promptId).catch((/** @type {any} */ failed) => {
          console.warn(`[generate] could not stop the run in ComfyUI: ${failed.message}`);
        });
      throw aborted();
    } finally {
      watch.close();
    }
  },
};
