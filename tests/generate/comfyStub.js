/**
 * A stand-in ComfyUI for the tests, and for trying NearEdit where there is
 * no graphics card: a small server that speaks the routes NearEdit's
 * client uses — `/system_stats`, `/object_info`, `POST /prompt`,
 * `/history/<id>`, `/queue`, `/interrupt`, `/view`, `/upload/image` and
 * the WebSocket `/ws?clientId=` — and answers like the real one, including
 * its ways of failing: node errors, a missing model, a dropped socket, an
 * interrupted run, a restart. It generates nothing: its "pictures" are flat
 * colours and its "clips" test bars. Run it by itself with
 * `node tests/generate/comfyStub.js [--port n] [--step-ms n]`.
 * Not a test file itself.
 * @module tests/generate/comfyStub
 */

import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { stubRoutes } from './comfyStubRoutes.js';
import { runPrompt } from './comfyStubRun.js';

/**
 * Start a stand-in ComfyUI.
 * @param {{ port?: number, stepMs?: number }} [options]
 * @returns {Promise<any>} `{ url, behave, prompts, uploads, stops, close }`:
 *   `behave` holds how runs go (`stepMs`, `failAt`, `noOutput`, `dropAfter`,
 *   `vanishAfter`, `interruptAfter` — counted in sampler steps); `prompts`,
 *   `uploads` and `stops` record what was asked
 */
export async function startComfyStub(options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'nearedit-comfystub-'));
  const behave = { stepMs: options.stepMs ?? 5, failAt: '', noOutput: false };
  Object.assign(behave, { dropAfter: 0, vanishAfter: 0, interruptAfter: 0 });
  /** @type {any} */
  const stub = { behave, prompts: [], uploads: new Set(), stops: [], history: {}, pending: [] };
  /** @type {Map<string, import('ws').WebSocket>} */
  const sockets = new Map();
  let [running, mood, count] = ['', '', 0];
  const sendTo = (
    /** @type {string} */ sid,
    /** @type {string} */ type,
    /** @type {object} */ data,
  ) => sockets.get(sid)?.send(JSON.stringify({ type, data }));
  const status = () => ({
    status: { exec_info: { queue_remaining: stub.pending.length + (running ? 1 : 0) } },
  });
  /** @type {Promise<void>} The run that is under way: a closing server waits for it */
  let work = Promise.resolve();
  const pump = () => {
    if (running || !stub.pending.length) return;
    work = runNext(stub.pending.shift());
  };
  const runNext = async (/** @type {any} */ { id, prompt, sid }) => {
    [running, mood] = [id, ''];
    const entry = await runPrompt(id, prompt, {
      ...{
        behave,
        dir,
        count: ++count,
        send: (type, data) => sendTo(sid, type, data),
        mood: () => mood,
      },
      stepped(steps) {
        if (steps === behave.dropAfter) sockets.get(sid)?.terminate();
        if (steps === behave.interruptAfter) mood = 'interrupted';
        if (steps === behave.vanishAfter) {
          sockets.get(sid)?.terminate();
          mood = 'vanished';
        }
      },
    });
    if (entry) stub.history[id] = entry;
    running = '';
    if (entry) sendTo(sid, 'executing', { node: null, prompt_id: id });
    pump();
  };

  const interrupt = (/** @type {string} */ id) => {
    if (running && (!id || id === running)) mood = 'interrupted';
  };
  const routes = stubRoutes(stub, { dir, pump, running: () => running, interrupt });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://stub');
    const past = /^\/history\/(.+)$/.exec(url.pathname);
    const route = routes[`${req.method} ${url.pathname}`];
    const reply = past ? { [past[1]]: stub.history[past[1]] } : await route?.(req, res, url);
    if (!past && !route) return res.writeHead(404).end();
    if (reply === undefined) return;
    const { status: code = 200, ...body } = reply;
    res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  });
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const sid = new URL(req.url || '/', 'http://stub').searchParams.get('clientId') || randomUUID();
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.set(sid, ws);
      ws.send(JSON.stringify({ type: 'status', data: { ...status(), sid } }));
      ws.on('close', () => sockets.get(sid) === ws && sockets.delete(sid));
    });
  });
  await new Promise((resolve, reject) => {
    // A port that is taken: nothing of this server stays behind.
    server.once('error', (err) => {
      rmSync(dir, { recursive: true, force: true });
      reject(err);
    });
    server.listen(options.port ?? 0, '127.0.0.1', () => resolve(null));
  });
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  stub.url = `http://127.0.0.1:${port}`;
  stub.close = async () => {
    mood = 'vanished';
    stub.pending = [];
    for (const ws of sockets.values()) ws.terminate();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(() => resolve(null)));
    // The run under way ends at its next step: only then is its folder removed for good.
    await work;
    rmSync(dir, { recursive: true, force: true });
  };
  return stub;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = (/** @type {string} */ name) => Number(process.argv[process.argv.indexOf(name) + 1]);
  const port = process.argv.includes('--port') ? flag('--port') : 8188;
  const stepMs = process.argv.includes('--step-ms') ? flag('--step-ms') : 150;
  const stub = await startComfyStub({ port, stepMs });
  console.log(`Stand-in ComfyUI on ${stub.url} — it generates nothing real`);
  const end = () => void stub.close().then(() => process.exit(0));
  process.once('SIGINT', end).once('SIGTERM', end);
}
