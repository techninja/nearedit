/**
 * The Ollama generator against a stand-in Ollama that answers as Ollama
 * documented image generation while it was an experiment (0.14.3 to 0.32)
 * — and, set to refuse, as later versions do. **No real Ollama ran this.**
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { generateStatus, makeGenerated } from '../../src/api/generate/index.js';
import { pictureExt } from '../../src/api/generate/backends/ollama.js';
import * as kit from './kit.js';

const FOREST = { kind: 'image', prompt: 'a foggy pine forest at dawn', seed: 7 };

describe('the Ollama generator, against the stand-in', () => {
  let box;
  let stub;
  let seed = 200;
  const fresh = (more = {}) => ({ ...FOREST, seed: seed++, ...more });
  const make = async (generate, more = {}, hooks = {}) =>
    makeGenerated({ ...(await kit.plan(box, generate, more)), ...hooks });
  const ollama = async () =>
    (await generateStatus({ fresh: true })).backends.find((backend) => backend.id === 'ollama');
  const listing = () => (existsSync(box.made) ? readdirSync(box.made) : []);

  before(async () => {
    box = kit.generateSandbox('generate-ollama');
    stub = await kit.startOllamaStub();
    process.env.OLLAMA_URL = stub.url;
  });
  afterEach(() => {
    Object.assign(stub.behave, {
      refuses: false,
      listsCapabilities: true,
      failAfter: 0,
      noImage: false,
      stepMs: 5,
    });
    delete process.env.OLLAMA_IMAGE_MODEL;
  });
  after(async () => {
    await stub.close();
    box.reset();
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('finds the model that generates images, and offers it as a preset', async () => {
    const found = await ollama();
    assert.deepEqual(
      [found.available, found.detail, found.makes],
      [true, 'Ollama 0.30.0 — x/z-image-turbo:latest', ['image']],
    );
    const status = await generateStatus();
    const preset = status.presets.find((one) => one.id === 'ollama');
    assert.deepEqual(
      [preset.name, preset.backend, preset.available, preset.model, preset.license],
      [
        'Ollama — x/z-image-turbo:latest',
        'ollama',
        true,
        'x/z-image-turbo:latest',
        'Apache License',
      ],
    );
    assert.equal(preset.revision, 'ollama:x/z-image-turbo:latest');
    assert.deepEqual(Object.keys(preset.knobs), ['steps']);
    assert.equal(status.defaults.image, 'ollama', 'with no ComfyUI, a picture comes from here');
    assert.equal(status.defaults.video, '');
  });

  it('asks model by model when the listing names no capabilities, or takes the one that is set', async () => {
    stub.behave.listsCapabilities = false;
    stub.shown.length = 0;
    assert.equal((await ollama()).detail, 'Ollama 0.30.0 — x/z-image-turbo:latest');
    assert.deepEqual(stub.shown, ['gemma4:latest', 'x/z-image-turbo:latest']);
    process.env.OLLAMA_IMAGE_MODEL = 'gemma4';
    assert.equal((await ollama()).detail, 'Ollama 0.30.0 — gemma4');
    process.env.OLLAMA_IMAGE_MODEL = 'x/flux2-klein';
    const missing = await ollama();
    assert.deepEqual(
      [missing.available, missing.reason],
      [false, 'Ollama has no model called x/flux2-klein (OLLAMA_IMAGE_MODEL)'],
    );
  });

  it('says what is missing when no model generates images, or nothing answers', async () => {
    const models = stub.behave.models;
    stub.behave.models = models.slice(0, 1);
    const none = await ollama();
    assert.equal(none.available, false);
    assert.match(
      none.reason,
      /has no model that generates images.*ollama pull x\/z-image-turbo \(it lists 1 models\)$/,
    );
    stub.behave.models = models;
    process.env.OLLAMA_URL = 'http://127.0.0.1:9';
    const gone = await ollama();
    assert.deepEqual([gone.available, gone.makes], [false, []]);
    assert.match(gone.reason, /^Ollama does not answer at http:\/\/127\.0\.0\.1:9/);
    await assert.rejects(kit.plan(box, fresh()), { status: 503 });
    process.env.OLLAMA_URL = stub.url;
    await ollama();
  });

  it('asks as the documentation of the experiment says, and keeps the picture', async () => {
    const heard = [];
    const generate = fresh({ negative: 'people', settings: { steps: 6 } });
    const hooks = {
      onProgress: (/** @type {number} */ f, /** @type {string} */ m) => void heard.push([f, m]),
    };
    const made = await make(generate, { width: 1920, height: 1080 }, hooks);
    assert.deepEqual(stub.asked.at(-1), {
      ...{ model: 'x/z-image-turbo:latest', prompt: 'a foggy pine forest at dawn' },
      ...{ width: 1280, height: 720, options: { seed: generate.seed }, stream: true, steps: 6 },
    });
    assert.deepEqual(kit.probeFile(made.file), {
      width: 1280,
      height: 720,
      frames: 1,
      duration: 0,
    });
    assert.deepEqual(
      [made.backend, made.preset, made.model, made.license, made.standIn],
      ['ollama', 'ollama', 'x/z-image-turbo:latest', 'Apache License', false],
    );
    assert.equal(made.note, 'Ollama takes no negative prompt: it was left out');
    assert.equal(made.basis, 'ollama|ollama:x/z-image-turbo:latest|1280x720|0f@0|');
    assert.deepEqual(heard[0], [0, 'Asking x/z-image-turbo:latest']);
    assert.deepEqual(
      heard.slice(1).map(([, message]) => message),
      [1, 2, 3, 4, 5, 6].map((n) => `Step ${n} of 6`),
    );
    await make(fresh());
    assert.equal(
      Object.hasOwn(stub.asked.at(-1), 'steps'),
      false,
      'the model’s own steps, unless set',
    );
    assert.equal((await make(generate, { width: 1920, height: 1080 })).cached, true);
  });

  it('says in plain words that a later Ollama does not generate images', async () => {
    stub.behave.refuses = true;
    const had = listing();
    await assert.rejects(make(fresh()), {
      status: 503,
      message:
        'This Ollama does not generate images: versions 0.14.3 to 0.32 did, as an experiment (on macOS), ' +
        'and later ones refuse it. Use ComfyUI, or a program of your own (GENERATE_COMMAND)',
    });
    assert.deepEqual(listing(), had);
  });

  it('passes on an error in the middle, and notices an answer without a picture', async () => {
    const had = listing();
    stub.behave.failAfter = 3;
    await assert.rejects(make(fresh()), { status: 502, message: 'Ollama: mlx: out of memory' });
    Object.assign(stub.behave, { failAfter: 0, noImage: true });
    await assert.rejects(make(fresh()), {
      status: 502,
      message: 'Ollama finished without a picture (x/z-image-turbo:latest)',
    });
    stub.behave.noImage = false;
    assert.deepEqual(listing(), had);
    assert.deepEqual(
      [
        Buffer.from('nonsense'),
        Buffer.from([0xff, 0xd8, 0xff]),
        Buffer.from('RIFFxxxxWEBPVP8 '),
      ].map(pictureExt),
      ['', 'jpg', 'webp'],
    );
  });

  it('hangs up when the job is cancelled, which stops Ollama too', async () => {
    stub.behave.stepMs = 100;
    const had = listing();
    const stop = new AbortController();
    const heard = [];
    const running = make(
      fresh({ settings: { steps: 100 } }),
      {},
      {
        signal: stop.signal,
        onProgress: (/** @type {number} */ _f, /** @type {string} */ message) =>
          void heard.push(message),
      },
    );
    await kit.until(() => heard.includes('Step 2 of 100'));
    stop.abort();
    await assert.rejects(running, { killedBy: 'aborted' });
    assert.equal(await kit.until(() => stub.dropped), 1, 'the stand-in saw the connection close');
    assert.deepEqual(listing(), had);
  });
});
