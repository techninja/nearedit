/**
 * `nearedit generate check` — the conformance check for a machine that has
 * a ComfyUI: every step said as it ends, and, with `--run`, one smallest
 * generation made and thrown away.
 * @module bin/lib/generateCheck
 */

import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UsageError } from './args.js';
import { DocumentError } from './document.js';

/** @typedef {import('./generateCommand.js').Io} Io */

/**
 * @param {string} id - A preset's id
 * @param {Record<string, any>} values - `run`, `url`
 * @param {Io} io
 * @returns {Promise<number>} Exit code: 0 every step passed, 1 otherwise
 * @throws {DocumentError} When there is no such preset, or it is not for ComfyUI
 */
export async function checkCommand(id, values, io) {
  if (values.url) process.env.COMFYUI_URL = values.url;
  const { BACKENDS, listPresets, loadPreset, makeGenerated } =
    await import('../../src/api/generate/index.js');
  const { comfyClient } = await import('../../src/api/generate/backends/comfyui/client.js');
  const { checkPreset } = await import('../../src/api/generate/backends/comfyui/check.js');
  const { getConfig } = await import('../../src/api/lib/config.js');
  const loaded = loadPreset(id);
  if (!loaded) {
    const known = listPresets()
      .map((one) => one.preset.id || '?')
      .join(', ');
    throw new DocumentError(
      `There is no preset called “${id}”. There ${known ? `is: ${known}` : 'are none'}.`,
    );
  }
  if (loaded.preset.backend !== 'comfyui')
    throw new UsageError(
      `“${id}” runs on ${loaded.preset.backend}: this check is for ComfyUI presets.`,
      'generate',
    );
  const url = getConfig().generate.comfyuiUrl;
  if (!url) {
    io.out('FAIL  ComfyUI answers — set COMFYUI_URL, or pass --url http://127.0.0.1:8188');
    return 1;
  }
  io.err(`checking “${id}” (${loaded.origin}: ${loaded.folder}) against ${url}`);
  if (loaded.preset.note) io.err(`note: ${loaded.preset.note}`);
  const run = async (/** @type {any} */ request) => {
    const folder = mkdtempSync(join(tmpdir(), 'nearedit-check-'));
    const started = Date.now();
    try {
      const onProgress = (/** @type {number} */ _f, /** @type {string} */ message) =>
        message && io.err(`      ${message}`);
      const made = await makeGenerated({
        folder,
        request,
        loaded,
        backend: BACKENDS.comfyui,
        onProgress,
      });
      const seconds = ((Date.now() - started) / 1000).toFixed(1);
      const length = made.duration ? `, ${made.duration} s` : '';
      const bytes = `${Math.round(statSync(made.file).size / 1024)} kB`;
      return `${made.width}×${made.height}${length}, ${bytes}, in ${seconds} s (asked ${request.width}×${request.height}, seed ${request.seed})`;
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };
  const steps = await checkPreset(loaded, comfyClient(url), {
    ...(values.run && { run }),
    onStep: ({ name, ok, detail }) =>
      io.out(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`),
  });
  const failed = steps.filter((step) => !step.ok).length;
  if (!failed && !values.run)
    io.err('nothing was generated: add --run to make one smallest picture or clip');
  io.err(failed ? `${failed} step(s) failed` : 'every step passed');
  return failed ? 1 : 0;
}
