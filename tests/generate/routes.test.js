/**
 * The generate routes, through mounted routers, with the stand-in ComfyUI
 * beside them: the status, a request that becomes a `generate` job in its
 * own lane — one at a time — with progress and a result, reuse of what was
 * made, cancelling, everything that is refused before a job exists, the
 * stand-in card at once, and the description of a generated file.
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { generateRouter } from '../../src/api/generate.js';
import { jobsRouter } from '../../src/api/jobs.js';
import * as kit from './kit.js';

const FOREST = { kind: 'image', prompt: 'a foggy pine forest at dawn\nwide shot', seed: 7 };

describe('generate routes', () => {
  let box;
  let api;
  let comfy;
  let seed = 400;
  const fresh = (more = {}) => ({ ...FOREST, seed: seed++, settings: { steps: 6 }, ...more });
  const get = (path) => kit.call(api.url, 'GET', `/api/${path}`);
  const post = (body, path = 'generate') => kit.call(api.url, 'POST', `/api/${path}`, body);
  const ask = (generate = fresh(), more = {}) =>
    post({ projectId: 'p1', generate, width: 1920, height: 1080, fps: 30, seconds: 5, ...more });
  const job = async (id) => (await get(`jobs/${id}`)).body;
  const finished = (id) =>
    kit.until(async () => {
      const found = await job(id);
      return ['complete', 'error', 'cancelled'].includes(found.status) && found;
    }, 20_000);
  const listing = () => (existsSync(box.made) ? readdirSync(box.made) : []);

  before(async () => {
    box = kit.generateSandbox('generate-routes');
    comfy = await kit.startComfyStub();
    process.env.COMFYUI_URL = comfy.url;
    api = await kit.serve(generateRouter, jobsRouter);
  });
  afterEach(() => {
    comfy.behave.stepMs = 5;
    comfy.behave.failAt = '';
    process.env.COMFYUI_URL = comfy.url;
  });
  after(async () => {
    await api.close();
    await comfy.close();
    box.reset();
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('GET /generate/status says which generators and presets there are', async () => {
    const { status, body } = await get('generate/status?fresh');
    assert.equal(status, 200);
    assert.deepEqual(
      body.backends.map((one) => [one.id, one.available]),
      [
        ...[
          ['standin', true],
          ['comfyui', true],
          ['ollama', false],
          ['command', false],
        ],
      ],
    );
    assert.deepEqual(
      body.presets.map((one) => [one.id, one.kind, one.backend, one.available]),
      [['ltxv-i2v', 'video', 'comfyui', true], ['ltxv-t2v', 'video', 'comfyui', true], ['still', 'image', 'comfyui', true]],
    );
    assert.deepEqual(body.defaults, { image: 'still', video: 'ltxv-t2v' });
    assert.equal(body.presets[0].knobs.steps.type, 'number');
  });

  it('POST /generate starts a job that reports progress and ends with the take', async () => {
    const generate = fresh();
    const { status, body } = await ask(generate, { clipId: 'clip_1' });
    assert.equal(status, 202);
    assert.match(body.key, /^[0-9a-f]{20}$/);
    assert.deepEqual([body.preset, body.backend], ['still', 'comfyui']);
    const done = await finished(body.jobId);
    assert.deepEqual(
      [done.type, done.status, done.progress, done.projectId, done.label],
      [
        'generate',
        'complete',
        100,
        'p1',
        `Generate picture: a foggy pine forest at dawn (seed ${generate.seed})`,
      ],
    );
    const { file, basis, ...rest } = done.result;
    assert.deepEqual(rest, {
      ...{
        key: body.key,
        kind: 'image',
        width: 1344,
        height: 768,
        duration: 0,
        seed: generate.seed,
      },
      ...{ backend: 'comfyui', preset: 'still', cached: false, standIn: false },
      ...{ model: 'Stable Diffusion XL Base 1.0', license: 'CreativeML Open RAIL++-M', note: '' },
      clipId: 'clip_1',
    });
    assert.ok(existsSync(file) && basis.startsWith('comfyui|'));
    assert.deepEqual(
      (await get(`jobs/${body.jobId}/result`)).body,
      done.result,
      'all of it is plain',
    );
    assert.ok(done.log.some((line) => line.startsWith('Made ')));

    const again = await finished((await ask(generate)).body.jobId);
    assert.deepEqual(
      [again.status, again.result.cached, again.result.file],
      ['complete', true, file],
    );
    assert.ok(again.log.some((line) => line.startsWith('Already made: ')));
  });

  it('runs one generation at a time, and shows progress while it runs', async () => {
    comfy.behave.stepMs = 40;
    const first = (await ask(fresh({ settings: { steps: 60 } }))).body.jobId;
    const second = (await ask()).body.jobId;
    const stepping = (/** @type {string} */ line) => /^KSampler: \d+ of 60$/.test(line);
    const midway = await kit.until(async () => {
      const found = await job(first);
      return found.log.some(stepping) && found;
    });
    assert.equal(midway.status, 'running');
    assert.ok(midway.progress > 10 && midway.progress < 100, `at ${midway.progress}%`);
    assert.equal((await job(second)).status, 'queued');
    assert.equal(
      comfy.prompts.length > 0 && comfy.pending.length,
      0,
      'the second is not in ComfyUI yet',
    );
    assert.equal((await finished(first)).status, 'complete');
    assert.equal((await finished(second)).status, 'complete');
  });

  it('cancelling a job stops the generator and leaves nothing', async () => {
    comfy.behave.stepMs = 100;
    const had = listing();
    const stops = comfy.stops.length;
    const running = (await ask(fresh({ settings: { steps: 60 } }))).body.jobId;
    const queued = (await ask()).body.jobId;
    await kit.until(async () => (await job(running)).progress > 2);
    const asked = comfy.prompts.length;
    assert.equal((await kit.call(api.url, 'DELETE', `/api/jobs/${queued}`)).status, 204);
    assert.equal((await kit.call(api.url, 'DELETE', `/api/jobs/${running}`)).status, 204);
    assert.equal((await job(running)).status, 'cancelled');
    await kit.until(() => comfy.stops.length > stops);
    assert.equal(comfy.stops.length, stops + 1);
    await kit.sleep(150);
    assert.equal((await job(queued)).status, 'cancelled');
    assert.equal(comfy.prompts.length, asked, 'the queued job never reached ComfyUI');
    assert.deepEqual(listing(), had);
  });

  it('a generator’s failure is the job’s error, in plain words', async () => {
    comfy.behave.failAt = 'VAEDecode';
    const done = await finished((await ask()).body.jobId);
    assert.equal(done.status, 'error');
    assert.match(done.error, /^ComfyUI stopped at node 8 \(VAEDecode\): Allocation on device\./);
  });

  it('refuses what cannot be made before a job exists', async () => {
    const jobs = (await get('jobs')).body.total;
    const refused = async (body, status, error) => {
      const answer = await post(body);
      assert.deepEqual([answer.status, answer.body.error], [status, error], JSON.stringify(body));
      return answer.body;
    };
    const base = { projectId: 'p1', generate: fresh() };
    await refused({}, 400, 'projectId required');
    await refused({ projectId: 'p1' }, 400, 'generate required');
    await refused({ ...base, projectId: 'nope' }, 404, 'Project not found');
    const empty = await refused(
      { ...base, generate: { prompt: '  ' } },
      422,
      'Invalid generate.prompt',
    );
    assert.deepEqual(empty.fields, { 'generate.prompt': 'Say what to make' });
    await refused({ ...base, width: 4 }, 422, 'Invalid width');
    await refused({ ...base, seconds: 'long' }, 422, 'Invalid seconds');
    await refused(
      { ...base, generate: fresh({ preset: 'wan' }) },
      422,
      'There is no preset called “wan”',
    );
    const video = fresh({ kind: 'video', preset: 'still' });
    await refused(
      { ...base, generate: video },
      422,
      '“Still picture” makes a picture, not a video',
    );
    // Narration has engines of its own (tests/speech/routes.test.js): here, none.
    process.env.SPEECH_PROVIDER = 'none';
    await refused(
      { ...base, generate: { kind: 'speech', text: 'Hello' } },
      503,
      'Speech is switched off (SPEECH_PROVIDER=none)',
    );
    delete process.env.SPEECH_PROVIDER;
    delete process.env.COMFYUI_URL;
    const none = await post(base);
    assert.equal(none.status, 503);
    assert.match(
      none.body.error,
      /^Nothing is connected that can make a picture\. Set COMFYUI_URL/,
    );
    assert.equal((await get('jobs')).body.total, jobs, 'no job was made');
  });

  it('POST /generate/standin answers the card at once, with nothing connected', async () => {
    delete process.env.COMFYUI_URL;
    const generate = fresh({ preset: 'not-there-yet' });
    const body = { projectId: 'p1', generate, width: 1080, height: 1920, clipId: 'c2' };
    const { status, body: made } = await post(body, 'generate/standin');
    assert.equal(status, 200);
    assert.deepEqual(
      [made.standIn, made.backend, made.width, made.height, made.cached, made.clipId, made.kind],
      [true, 'standin', 720, 1280, false, 'c2', 'image'],
    );
    assert.ok(existsSync(made.file));
    assert.equal((await post(body, 'generate/standin')).body.cached, true);
    assert.equal((await post({ projectId: 'nope', generate }, 'generate/standin')).status, 404);
    assert.equal((await post({ projectId: 'p1' }, 'generate/standin')).status, 400);
  });

  it('GET /generate/meta says what a generated file was made from', async () => {
    const generate = fresh({ negative: 'people' });
    const done = await finished((await ask(generate)).body.jobId);
    const { status, body } = await get(`generate/meta?projectId=p1&key=${done.result.key}`);
    assert.equal(status, 200);
    assert.deepEqual(
      [
        body.key,
        body.file,
        body.backend,
        body.preset,
        body.request.negative,
        body.request.knobs.steps,
      ],
      [done.result.key, `${done.result.key}.png`, 'comfyui', 'still', 'people', 6],
    );
    assert.equal(body.request.prompt, generate.prompt);
    assert.equal((await get('generate/meta?projectId=p1&key=../x')).status, 400);
    assert.equal((await get(`generate/meta?projectId=p1&key=${'0'.repeat(20)}`)).status, 404);
    assert.equal((await get(`generate/meta?projectId=nope&key=${done.result.key}`)).status, 404);
  });
});
