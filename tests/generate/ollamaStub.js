/**
 * A stand-in Ollama for the tests: `/api/version`, `/api/tags`,
 * `/api/show` and `/api/generate`, answering as Ollama documented image
 * generation while it was an experiment (0.14.3 to 0.32: a stream of
 * `{ completed, total }` lines, then `{ image, done }`) — or, set to
 * `refuses`, as later versions do: 400 "image generation models are not
 * currently supported". It generates nothing: its picture is a flat
 * colour made with FFmpeg. Not a test file itself.
 * @module tests/generate/ollamaStub
 */

import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';

const REFUSAL = 'image generation models are not currently supported';

/**
 * Start a stand-in Ollama.
 * @param {{ stepMs?: number }} [options]
 * @returns {Promise<any>} `{ url, behave, asked, close }`: `behave` holds
 *   how it answers (`refuses`, `listsCapabilities`, `models`, `failAfter`,
 *   `noImage`, `stepMs`); `asked` records the bodies of `/api/generate`
 */
export async function startOllamaStub(options = {}) {
  const behave = { refuses: false, listsCapabilities: true, failAfter: 0, noImage: false };
  Object.assign(behave, { stepMs: options.stepMs ?? 5, version: '0.30.0' });
  Object.assign(behave, {
    models: [
      { name: 'gemma4:latest', capabilities: ['completion', 'vision'] },
      { name: 'x/z-image-turbo:latest', capabilities: ['image'] },
    ],
  });
  /** @type {any} */
  const stub = { behave, asked: [], shown: [], dropped: 0 };
  const json = (/** @type {any} */ res, /** @type {number} */ code, /** @type {object} */ body) =>
    res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(String(Buffer.concat(chunks))) : {};
    const route = `${req.method} ${req.url}`;
    if (route === 'GET /api/version') return json(res, 200, { version: behave.version });
    if (route === 'GET /api/tags') {
      const models = behave.models.map((/** @type {any} */ { name, capabilities }) => ({
        ...{ name, model: name, size: 1, digest: 'x' },
        ...(behave.listsCapabilities && { capabilities }),
      }));
      return json(res, 200, { models });
    }
    if (route === 'POST /api/show') {
      stub.shown.push(body.model);
      const found = behave.models.find((/** @type {any} */ model) => model.name === body.model);
      if (!found) return json(res, 404, { error: `model '${body.model}' not found` });
      const license = 'Apache License\nVersion 2.0, January 2004';
      return json(res, 200, { license, capabilities: found.capabilities, details: {} });
    }
    if (route !== 'POST /api/generate') return json(res, 404, { error: 'not found' });
    stub.asked.push(body);
    if (behave.refuses) return json(res, 400, { error: REFUSAL });
    if (body.width > 4096 || body.height > 4096)
      return json(res, 400, { error: 'width and height must be <= 4096' });
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    let gone = false;
    req.socket.on('close', () => {
      gone = true;
    });
    const line = (/** @type {object} */ data) =>
      res.write(
        `${JSON.stringify({ model: body.model, created_at: new Date().toISOString(), ...data })}\n`,
      );
    const total = body.steps || 8;
    for (let step = 1; step <= total; step++) {
      await new Promise((resolve) => setTimeout(resolve, behave.stepMs));
      if (gone) return void stub.dropped++;
      if (step === behave.failAfter)
        return res.end(`${JSON.stringify({ error: 'mlx: out of memory' })}\n`);
      line({ completed: step, total, done: false });
    }
    const colour = (Math.abs((body.options?.seed ?? 0) * 2654435761) % 0xffffff)
      .toString(16)
      .padStart(6, '0');
    const size = `${body.width || 1024}x${body.height || 1024}`;
    const quiet = ['-v', 'error', '-nostdin', '-f', 'lavfi', '-i', `color=c=0x${colour}:s=${size}`];
    const png = execFileSync('ffmpeg', [
      ...quiet,
      '-frames:v',
      '1',
      '-f',
      'image2pipe',
      '-c:v',
      'png',
      '-',
    ]);
    line({
      ...(!behave.noImage && { image: png.toString('base64') }),
      done: true,
      done_reason: 'stop',
    });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  stub.url = `http://127.0.0.1:${port}`;
  stub.close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(() => resolve(null)));
  };
  return stub;
}
