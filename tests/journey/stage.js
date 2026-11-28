/**
 * The stage of the journey: a fresh test project, the web recorder's test
 * site, a stand-in generator, and a NearEdit server of its own on a free
 * port with private data — everything in one temporary folder, removed
 * when the journey ends. Not a test file itself.
 * @module tests/journey/stage
 */

import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTestProject } from '../../scripts/make-test-project.js';
import { startComfyStub } from '../generate/comfyStub.js';
import { startSite } from '../web/site.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const sleep = (/** @type {number} */ ms) => new Promise((done) => setTimeout(done, ms));

/** @returns {Promise<number>} A port nothing listens on */
function freePort() {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('node:net').AddressInfo} */ (probe.address());
      probe.close(() => resolve(port));
    });
  });
}

/**
 * Wait until the server answers.
 * @param {string} base
 * @param {import('node:child_process').ChildProcess} child
 * @param {string} log - Its output, for the error message
 */
async function answers(base, child, log) {
  const started = Date.now();
  for (;;) {
    if (child.exitCode !== null)
      throw new Error(`the server stopped:\n${readFileSync(log, 'utf8')}`);
    const ok = await fetch(`${base}/api/projects`).then(
      (res) => res.ok,
      () => false,
    );
    if (ok) return;
    if (Date.now() - started > 30_000) throw new Error('the server did not start in 30 s');
    await sleep(200);
  }
}

/**
 * Set the stage.
 * @param {{ folder?: string }} [options] - `folder`: where to work (kept
 *   afterwards); by default a temporary folder that is removed
 * @returns {Promise<any>} `{ dir, root, downloads, shots, base, site, comfy,
 *   project, close }` — `base` is the server's address, `project` what
 *   `makeTestProject` returned, `close()` stops everything
 */
export async function openStage(options = {}) {
  const dir = options.folder || mkdtempSync(join(tmpdir(), 'nearedit-journey-'));
  const paths = {
    dir,
    root: join(dir, 'root'),
    data: join(dir, 'data'),
    downloads: join(dir, 'downloads'),
    shots: join(dir, 'shots'),
  };
  for (const path of Object.values(paths)) mkdirSync(path, { recursive: true });
  const project = makeTestProject(join(paths.root, 'park'));
  const site = await startSite();
  const comfy = await startComfyStub({ stepMs: 40 });
  const port = await freePort();
  const log = join(dir, 'server.log');
  const out = openSync(log, 'w');
  const env = {
    ...process.env,
    ...{ PORT: String(port), NEAREDIT_DATA_DIR: paths.data, BROWSE_ROOTS: paths.root },
    ...{ WEB_CAPTURE_ALLOW: site.allow, COMFYUI_URL: comfy.url },
    // No model of any kind: what the journey checks must not depend on one.
    ...{ LLM_PROVIDER: 'none', VISION_PROVIDER: 'none', TRANSCRIBE_PROVIDER: 'none' },
  };
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env,
    stdio: ['ignore', out, out],
  });
  const base = `http://localhost:${port}`;
  const close = async () => {
    child.kill();
    await site.close();
    await comfy.close();
    if (!options.folder) rmSync(dir, { recursive: true, force: true });
  };
  try {
    await answers(base, child, log);
  } catch (error) {
    await close();
    throw error;
  }
  return { ...paths, base, site, comfy, project, log, close };
}
