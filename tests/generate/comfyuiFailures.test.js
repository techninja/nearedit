/**
 * The ComfyUI generator when things go wrong, against the stand-in
 * ComfyUI: a workflow that is refused (a missing model, a node that is not
 * installed, a value out of range) said as a sentence that names the
 * preset's field; a run that fails, is interrupted or is forgotten; a
 * socket that drops; a server that is not there or goes away; a job that
 * is cancelled. Whatever happens, nothing is left behind.
 */
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeGenerated } from '../../src/api/generate/index.js';
import { comfyui } from '../../src/api/generate/backends/comfyui.js';
import * as kit from './kit.js';

const FOREST = { kind: 'image', prompt: 'a foggy pine forest at dawn', seed: 7 };
const QUIET = {
  stepMs: 5,
  failAt: '',
  noOutput: false,
  dropAfter: 0,
  vanishAfter: 0,
  interruptAfter: 0,
};

describe('the ComfyUI generator when things go wrong', () => {
  let box;
  let comfy;
  let seed = 100;
  /** A description nobody made yet, so every test really runs. */
  const fresh = (more = {}) => ({ ...FOREST, seed: seed++, settings: { steps: 8 }, ...more });
  const make = async (generate, hooks = {}) =>
    makeGenerated({ ...(await kit.plan(box, generate)), ...hooks });
  const listing = () => (existsSync(box.made) ? readdirSync(box.made) : []);
  /** @type {string[]} */
  let had = [];
  const nothingMade = () => assert.deepEqual(listing(), had);

  before(async () => {
    box = kit.generateSandbox('generate-comfyui-failures');
    comfy = await kit.startComfyStub();
    process.env.COMFYUI_URL = comfy.url;
    comfyui.patience = { silentMs: 80, pollMs: 30, lost: 3, gone: 2 };
  });
  beforeEach(() => {
    had = listing();
  });
  afterEach(() => Object.assign(comfy.behave, QUIET));
  after(async () => {
    await comfy.close();
    delete comfyui.patience;
    box.reset();
    box.cleanup();
  });

  it('says which setting names a model that is not installed', async () => {
    const generate = fresh({ settings: { checkpoint: 'dreamshaper_8.safetensors' } });
    await assert.rejects(make(generate), {
      status: 422,
      message:
        'ComfyUI will not run “Still picture”: “Checkpoint” (node 4, ckpt_name): ' +
        '"dreamshaper_8.safetensors" is not something this ComfyUI has — the model file is not installed there',
    });
    nothingMade();
  });

  it('says so for a value out of range, and for a node that is not installed', async () => {
    const folder = join(box.data, 'workflows', 'odd');
    mkdirSync(folder, { recursive: true });
    const header = {
      ...{
        id: 'odd',
        name: 'Odd',
        kind: 'image',
        backend: 'comfyui',
        workflow: 'w.json',
        output: '9',
      },
      inputs: { prompt: ['6', 'text'], width: ['5', 'width'] },
      knobs: {
        steps: { input: ['3', 'steps'], type: 'number', default: 20, max: 99999, label: 'Steps' },
      },
      limits: { sizes: [[8, 8]] },
    };
    const graph = {
      3: {
        class_type: 'KSampler',
        inputs: {
          steps: 20,
          cfg: 7,
          sampler_name: 'euler',
          scheduler: 'normal',
          seed: 1,
          denoise: 1,
          model: ['4', 0],
          positive: ['6', 0],
          negative: ['6', 0],
          latent_image: ['5', 0],
        },
      },
      4: {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: 'sd_xl_base_1.0.safetensors' },
      },
      5: { class_type: 'EmptyLatentImage', inputs: { width: 64, height: 64, batch_size: 1 } },
      6: { class_type: 'CLIPTextEncode', inputs: { text: '', clip: ['4', 1] } },
      9: { class_type: 'SaveImage', inputs: { images: ['3', 0] } },
    };
    writeFileSync(join(folder, 'preset.json'), JSON.stringify(header));
    writeFileSync(join(folder, 'w.json'), JSON.stringify(graph));
    await assert.rejects(make(fresh({ preset: 'odd', settings: { steps: 20000 } })), (err) => {
      assert.equal(err.status, 422);
      assert.match(err.message, /“Steps” \(node 3, steps\): Value 20000 bigger than max of 10000/);
      assert.match(
        err.message,
        /node 9, filename_prefix has no value: the workflow file is incomplete/,
      );
      return true;
    });
    const custom = {
      ...graph,
      9: {
        class_type: 'FancySaver',
        inputs: { images: ['3', 0] },
        _meta: { title: 'Fancy Saver' },
      },
    };
    writeFileSync(join(folder, 'w.json'), JSON.stringify(custom));
    await assert.rejects(make(fresh({ preset: 'odd' })), {
      status: 422,
      message:
        "ComfyUI cannot run “Odd”: Node 'Fancy Saver' not found. The custom node may not be installed. (Node ID '#9')",
    });
    rmSync(folder, { recursive: true });
    nothingMade();
  });

  it('passes on why a node failed in the middle of a run', async () => {
    comfy.behave.failAt = 'KSampler';
    await assert.rejects(make(fresh()), {
      status: 502,
      message:
        'ComfyUI stopped at node 3 (KSampler): Allocation on device. The graphics card ran out of ' +
        'memory: try a smaller size or a shorter clip.',
    });
    nothingMade();
  });

  it('gets its picture although the socket dropped in the middle', async () => {
    comfy.behave.dropAfter = 2;
    const heard = [];
    const made = await make(fresh(), { onProgress: (_f, message) => void heard.push(message) });
    assert.ok(existsSync(made.file));
    assert.ok(heard.includes('Lost the connection to ComfyUI — waiting for the result'));
    assert.equal(heard.includes('KSampler: 8 of 8'), false, 'the last steps were not heard');
  });

  it('says so when the run was interrupted in ComfyUI, or saved nothing', async () => {
    comfy.behave.interruptAfter = 3;
    await assert.rejects(make(fresh()), {
      status: 502,
      message: 'The run was interrupted in ComfyUI itself',
    });
    Object.assign(comfy.behave, QUIET, { noOutput: true });
    await assert.rejects(make(fresh()), {
      status: 502,
      message:
        'ComfyUI finished, but node 9 saved no file — is "output" in the preset the node that saves?',
    });
    nothingMade();
  });

  it('notices a ComfyUI that forgot the job, or is gone', async () => {
    comfy.behave.vanishAfter = 2;
    await assert.rejects(make(fresh()), {
      status: 502,
      message: 'ComfyUI no longer has this job — was it restarted?',
    });
    const other = await kit.startComfyStub({ stepMs: 100 });
    process.env.COMFYUI_URL = other.url;
    const running = make(fresh({ settings: { steps: 60 } }));
    await kit.until(() => other.prompts.length);
    await kit.sleep(60);
    await other.close();
    await assert.rejects(running, {
      status: 503,
      message: 'ComfyUI went away during the generation',
    });
    await assert.rejects(make(fresh()), {
      status: 503,
      message: /ComfyUI does not answer at http/,
    });
    process.env.COMFYUI_URL = comfy.url;
    nothingMade();
  });

  it('stops the run in ComfyUI when the job is cancelled, and leaves nothing', async () => {
    comfy.behave.stepMs = 100;
    const runs = Object.keys(comfy.history).length;
    const stop = new AbortController();
    const heard = [];
    const running = make(fresh({ settings: { steps: 60 } }), {
      signal: stop.signal,
      onProgress: (_f, message) => void heard.push(message),
    });
    await kit.until(() => heard.some((message) => /^KSampler: 2 of/.test(message)));
    stop.abort();
    await assert.rejects(running, { killedBy: 'aborted' });
    assert.equal(comfy.stops.length, 1);
    assert.match(comfy.stops[0], /^[0-9a-f-]{36}$/, 'the interrupt names the prompt');
    const { status } = await kit.until(() => Object.values(comfy.history)[runs]);
    assert.equal(status.status_str, 'error');
    assert.equal(status.messages.at(-1)[0], 'execution_interrupted');
    nothingMade();
    const before = new AbortController();
    before.abort();
    await assert.rejects(make(fresh(), { signal: before.signal }), { killedBy: 'aborted' });
  });

  it('takes a queued run out of the queue without interrupting the one that runs', async () => {
    comfy.behave.stepMs = 100;
    const long = new AbortController();
    const first = make(fresh({ settings: { steps: 60 } }), { signal: long.signal });
    await kit.until(() => comfy.prompts.length);
    const stop = new AbortController();
    const second = make(fresh(), { signal: stop.signal });
    await kit.until(() => comfy.pending.length === 1);
    const stops = comfy.stops.length;
    stop.abort();
    await assert.rejects(second, { killedBy: 'aborted' });
    assert.deepEqual([comfy.pending.length, comfy.stops.length], [0, stops]);
    const still = await Promise.race([
      first.then(() => 'over'),
      kit.sleep(150).then(() => 'running'),
    ]);
    assert.equal(still, 'running', 'the other run went on');
    long.abort();
    await assert.rejects(first, { killedBy: 'aborted' });
    assert.equal(comfy.stops.length, stops + 1);
  });
});
