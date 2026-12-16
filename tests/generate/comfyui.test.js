/**
 * The ComfyUI generator against the stand-in ComfyUI: a workflow filled
 * from the request, queued, followed over the socket and fetched — a
 * still and a clip — reuse of what was made, a start picture uploaded
 * first, and the casual choice of a preset. **No real ComfyUI ran this.**
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateKey, importWorkflow } from '../../src/utils/generate/index.js';
import { generateStatus, makeGenerated, readMeta } from '../../src/api/generate/index.js';
import * as kit from './kit.js';

const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const FOREST = {
  kind: 'image',
  prompt: 'a foggy pine forest at dawn',
  negative: 'people',
  seed: 7,
};

/** Import a fixture workflow into the sandbox's own preset store. */
function install(box, name, change = (/** @type {any} */ preset) => preset) {
  const workflow = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), 'utf8'));
  const { preset } = importWorkflow(workflow, { id: name, name });
  const folder = join(box.data, 'workflows', name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, 'preset.json'),
    JSON.stringify(change({ ...preset, model: 'Wan 2.1', license: 'Apache 2.0' })),
  );
  cpSync(join(FIXTURES, `${name}.json`), join(folder, 'workflow.json'));
}

describe('the ComfyUI generator, against the stand-in', () => {
  let box;
  let comfy;
  const make = async (generate, more = {}, hooks = {}) =>
    makeGenerated({ ...(await kit.plan(box, generate, more)), ...hooks });

  before(async () => {
    box = kit.generateSandbox('generate-comfyui');
    comfy = await kit.startComfyStub();
    process.env.COMFYUI_URL = comfy.url;
    install(box, 'wan21-t2v');
    install(box, 'wan21-i2v');
  });
  after(async () => {
    await comfy.close();
    box.reset();
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('is there, and the shipped still preset is what a picture gets by default', async () => {
    const status = await generateStatus({ fresh: true });
    const comfyui = status.backends.find((backend) => backend.id === 'comfyui');
    assert.deepEqual(
      [comfyui.available, comfyui.detail, comfyui.makes],
      [true, 'ComfyUI 0.0.0-standin — stand-in (no graphics card)', ['image', 'video']],
    );
    // Of the two video presets the default is the one that begins from words alone.
    assert.deepEqual(status.defaults, { image: 'still', video: 'wan21-t2v' });
    const still = status.presets.find((preset) => preset.id === 'still');
    assert.deepEqual([still.origin, still.available, still.reason], ['shipped', true, '']);
    assert.match(still.revision, /^[0-9a-f]{20}$/);
    assert.deepEqual(Object.keys(still.knobs), [
      'checkpoint',
      'steps',
      'cfg',
      'sampler',
      'scheduler',
    ]);
    assert.equal(still.knobs.steps.input, undefined, 'knobs arrive as parameter specs');
    assert.deepEqual(still.inputs, ['prompt', 'negative', 'seed', 'width', 'height']);
    assert.match(still.note, /Not yet run on a real ComfyUI/);
  });

  it('fills the workflow, follows it over the socket and keeps the picture', async () => {
    /** @type {[number, string][]} */
    const heard = [];
    const onProgress = (/** @type {number} */ f, /** @type {string} */ m) =>
      void heard.push([f, m]);
    const generate = { ...FOREST, settings: { steps: 6, cfg: 4.5 } };
    const made = await make(generate, { width: 1920, height: 1080, clipId: 'c1' }, { onProgress });
    const sent = comfy.prompts.at(-1);
    assert.equal(sent['6'].inputs.text, 'a foggy pine forest at dawn');
    assert.equal(sent['7'].inputs.text, 'people');
    assert.deepEqual(
      [sent['3'].inputs.seed, sent['3'].inputs.steps, sent['3'].inputs.cfg],
      [7, 6, 4.5],
    );
    assert.deepEqual([sent['5'].inputs.width, sent['5'].inputs.height], [1344, 768]);
    assert.equal(sent['4'].inputs.ckpt_name, 'sd_xl_base_1.0.safetensors');
    assert.equal(sent['9'].inputs.filename_prefix, 'NearEdit');

    assert.equal(made.file, join(box.made, `${made.key}.png`));
    assert.deepEqual(kit.probeFile(made.file), {
      width: 1344,
      height: 768,
      frames: 1,
      duration: 0,
    });
    const { file: _f, key, basis, ...rest } = made;
    assert.deepEqual(rest, {
      ...{ kind: 'image', width: 1344, height: 768, duration: 0, seed: 7, backend: 'comfyui' },
      ...{ preset: 'still', cached: false, standIn: false },
      ...{
        model: 'Stable Diffusion XL Base 1.0',
        license: 'CreativeML Open RAIL++-M',
        note: '',
        clipId: 'c1',
      },
    });
    assert.match(basis, /^comfyui\|[0-9a-f]{20}\|1344x768\|0f@0\|$/);
    assert.equal(key, generateKey({ ...generate, preset: '', start: '' }, basis));
    const words = heard.map(([, message]) => message);
    assert.deepEqual(words.slice(0, 2), ['Connecting to ComfyUI', 'Queued in ComfyUI']);
    assert.ok(words.includes('Running CheckpointLoaderSimple'));
    assert.ok(words.includes('KSampler: 3 of 6'));
    assert.equal(words.at(-1), 'Fetching NearEdit_00001_.png');
    const numbers = heard.map(([fraction]) => fraction);
    assert.deepEqual(
      numbers,
      [...numbers].sort((a, b) => a - b),
      'progress only grows',
    );
    assert.ok(numbers.some((n) => n > 0.2 && n < 0.9));

    const meta = readMeta(box.project, key);
    assert.equal(meta.request.prompt, 'a foggy pine forest at dawn');
    assert.deepEqual([meta.request.width, meta.request.knobs.steps], [1344, 6]);
    const sidecar = JSON.parse(readFileSync(`${made.file}.nearedit.json`, 'utf8'));
    assert.deepEqual(sidecar.source, {
      ...{ title: 'AI-generated picture', creator: 'Stable Diffusion XL Base 1.0' },
      ...{ provider: 'generated', license: 'CreativeML Open RAIL++-M' },
    });
  });

  it('never runs the same description twice, and makes another take for another seed', async () => {
    const asked = comfy.prompts.length;
    const generate = { ...FOREST, settings: { steps: 6, cfg: 4.5 } };
    const again = await make(generate, { width: 1920, height: 1080 });
    assert.deepEqual([again.cached, comfy.prompts.length], [true, asked]);
    const tall = await make(generate, { width: 1080, height: 1920 });
    assert.deepEqual([tall.cached, tall.width, tall.height], [false, 768, 1344]);
    const other = await make({ ...generate, seed: 8 }, { width: 1920, height: 1080 });
    assert.notEqual(other.key, again.key);
    assert.notDeepEqual(kit.firstPixel(other.file), kit.firstPixel(again.file));
    assert.ok(existsSync(again.file) && existsSync(other.file), 'both takes are kept');
  });

  it('names the checkpoint a person put in, in the credit', async () => {
    const settings = { steps: 2, checkpoint: 'v1-5-pruned-emaonly.safetensors' };
    const made = await make({ ...FOREST, settings });
    assert.deepEqual([made.model, made.license], ['v1-5-pruned-emaonly', '']);
    assert.equal(comfy.prompts.at(-1)['4'].inputs.ckpt_name, 'v1-5-pruned-emaonly.safetensors');
  });

  it('makes a clip: frames and rate as the preset allows, and says what it shortened', async () => {
    const fox = { kind: 'video', prompt: 'a fox in the snow', seed: 3, preset: 'wan21-t2v' };
    const made = await make(fox, { width: 1920, height: 1080, fps: 30, seconds: 6 });
    const sent = comfy.prompts.at(-1);
    assert.deepEqual(
      [
        sent['40'].inputs.width,
        sent['40'].inputs.height,
        sent['40'].inputs.length,
        sent['49'].inputs.fps,
      ],
      [832, 480, 33, 16],
    );
    assert.equal(sent['6'].inputs.text, 'a fox in the snow');
    assert.equal(made.file, join(box.made, `${made.key}.mp4`));
    assert.deepEqual(kit.probeFile(made.file), {
      width: 832,
      height: 480,
      frames: 33,
      duration: 2.0625,
    });
    assert.deepEqual([made.kind, made.duration, made.preset], ['video', 2.0625, 'wan21-t2v']);
    assert.equal(made.note, 'Asked for 6 s; “wan21-t2v” makes 2.06 s');
    assert.match(made.basis, /\|832x480\|33f@16\|$/);
    const short = await make(fox, { width: 1920, height: 1080, seconds: 1 });
    assert.deepEqual([kit.probeFile(short.file).frames, short.note], [17, '']);
  });

  it('uploads a start picture first and points the workflow at it', async () => {
    const still = await make({ ...FOREST, settings: { steps: 1 } });
    const turn = {
      kind: 'video',
      prompt: 'she turns around',
      preset: 'wan21-i2v',
      start: still.file,
    };
    const made = await make(turn, { seconds: 1 });
    const name = `nearedit-${made.key}.png`;
    assert.deepEqual([...comfy.uploads], [name]);
    const sent = comfy.prompts.at(-1);
    assert.equal(sent['52'].inputs.image, name);
    assert.equal(sent['50'].inputs.length, 17);
    assert.match(made.basis, /\|\d+-\d+$/, 'the picture as it is now is part of the key');
    const outside = { ...turn, start: join(dirname(box.root), 'elsewhere.png') };
    await assert.rejects(make(outside), { status: 403, message: /The start picture/ });
    await assert.rejects(make({ ...turn, start: 'missing.png' }), { status: 404 });
    writeFileSync(join(box.project, 'notes.txt'), 'x');
    await assert.rejects(make({ ...turn, start: 'notes.txt' }), { status: 422 });
    const ignored = await make({ ...FOREST, seed: 99, settings: { steps: 1 }, start: still.file });
    assert.equal(ignored.note, '"Still picture" takes no start picture: it was left out');
  });

  it('gives a clip that names no preset one that begins as it does', async () => {
    // Both video presets are installed, and the one that animates a picture comes first.
    const words = { kind: 'video', prompt: 'waves on a beach', seed: 5 };
    const fromWords = await make(words, { seconds: 1 });
    assert.equal(fromWords.preset, 'wan21-t2v', 'words alone: not the preset that needs a picture');
    const still = await make({ ...FOREST, seed: 7, settings: { steps: 1 } });
    const fromPicture = await make({ ...words, start: still.file }, { seconds: 1 });
    assert.equal(fromPicture.preset, 'wan21-i2v', 'a start picture: the preset that takes one');
  });
});
