/**
 * The stand-in card and the preset store — the parts of generation that
 * run for real anywhere: a card for any shape of timeline, at once and
 * with nothing connected, kept by its key; and presets read from the
 * repository and the data folder, the data folder's winning.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateKey } from '../../src/utils/generate/index.js';
import {
  SHIPPED_DIR,
  generateStatus,
  listPresets,
  loadPreset,
  makeGenerated,
} from '../../src/api/generate/index.js';
import { drawCard } from '../../src/api/generate/backends/standinCard.js';
import * as kit from './kit.js';

const FOREST = { kind: 'image', prompt: 'a foggy pine forest at dawn, wide shot', seed: 12345 };

describe('the stand-in card', () => {
  let box;
  const card = async (generate, more = {}) =>
    makeGenerated(await kit.plan(box, generate, { standin: true, ...more }));

  before(() => {
    box = kit.generateSandbox('generate-standin');
  });
  after(() => {
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('is drawn at once, in the shape of the timeline, with nothing connected', async () => {
    const shapes = [
      [1920, 1080, 1280, 720],
      [1080, 1920, 720, 1280],
      [1080, 1080, 1080, 1080],
      [640, 360, 640, 360],
    ];
    for (const [width, height, w, h] of shapes) {
      const made = await card(FOREST, { width, height });
      assert.deepEqual([made.width, made.height, made.duration], [w, h, 0]);
      assert.deepEqual(kit.probeFile(made.file), { width: w, height: h, frames: 1, duration: 0 });
      assert.equal(made.basis, `standin|card-1|${w}x${h}|0f@0|`);
    }
    const made = await card(FOREST, { width: 1920, height: 1080, clipId: 'c9' });
    const { file, key, basis, ...rest } = made;
    assert.deepEqual(rest, {
      ...{ kind: 'image', width: 1280, height: 720, duration: 0, seed: 12345, backend: 'standin' },
      ...{
        preset: '',
        cached: true,
        standIn: true,
        model: '',
        license: '',
        note: '',
        clipId: 'c9',
      },
    });
    assert.equal(file, join(box.made, `${key}.png`));
    assert.equal(
      key,
      generateKey({ ...FOREST, negative: '', preset: '', settings: {}, start: '' }, basis),
    );
    assert.equal(existsSync(`${file}.nearedit.json`), false, 'a card owes nobody a credit');
  });

  it('is another card for another description, and stands in for a video too', async () => {
    const one = await card(FOREST);
    const other = await card({ ...FOREST, prompt: 'a desert' });
    const video = await card({ ...FOREST, kind: 'video', preset: 'no-such-preset' });
    assert.equal(new Set([one.key, other.key, video.key]).size, 3);
    assert.deepEqual(
      [video.kind, video.standIn, video.file.endsWith('.png')],
      ['video', true, true],
    );
    assert.equal((await card({ kind: 'image', prompt: '' })).standIn, true, 'even before a prompt');
    // Narration stands in too — as silence, not as a card (tests/speech/maker.test.js).
    const said = await card({ kind: 'speech', text: 'Hello' });
    assert.deepEqual([said.kind, said.standIn, said.file.endsWith('.wav')], ['speech', true, true]);
  });

  it('shows the prompt: words on a dark ground, cut when there are too many', () => {
    const pixels = (/** @type {Buffer} */ png) => {
      const file = join(box.root, 'card.png');
      writeFileSync(file, png);
      return kit.firstPixel(file);
    };
    const short = drawCard({
      width: 640,
      height: 360,
      kind: 'image',
      words: 'a forest',
      facts: ['seed 1'],
    });
    const long = drawCard({
      width: 640,
      height: 360,
      kind: 'video',
      words: 'a forest of words '.repeat(400),
    });
    const none = drawCard({ width: 64, height: 64, kind: 'image', words: '' });
    assert.ok(
      pixels(short).every((channel) => channel < 60),
      'the ground is dark',
    );
    assert.ok(short.length > 4000 && long.length > short.length && none.length > 200);
    assert.notDeepEqual(
      short,
      drawCard({ width: 640, height: 360, kind: 'image', words: 'a desert' }),
    );
  });
});

describe('the preset store', () => {
  let box;
  const own = (/** @type {string} */ id) => join(box.data, 'workflows', id);

  before(() => {
    box = kit.generateSandbox('generate-presets');
  });
  after(() => box.cleanup());

  it('lists what ships with NearEdit, each preset with its revision', () => {
    assert.deepEqual(readdirSync(SHIPPED_DIR), ['ltxv-i2v', 'ltxv-t2v', 'still']);
    const [ltxvI2v, ltxvT2v, still] = listPresets();
    assert.deepEqual([still.preset.id, still.origin, still.problems], ['still', 'shipped', []]);
    assert.deepEqual([ltxvI2v.preset.id, ltxvI2v.origin], ['ltxv-i2v', 'shipped']);
    assert.deepEqual([ltxvT2v.preset.id, ltxvT2v.origin], ['ltxv-t2v', 'shipped']);
    assert.match(still.revision, /^[0-9a-f]{20}$/);
    assert.equal(loadPreset('still').revision, still.revision);
    assert.equal(loadPreset('nope'), null);
    assert.equal(loadPreset('../still'), null);
  });

  it('lets a preset in the data folder win, and gives it a new revision when a file changes', () => {
    const shipped = loadPreset('still').revision;
    cpSync(join(SHIPPED_DIR, 'still'), own('still'), { recursive: true });
    const copied = loadPreset('still');
    assert.deepEqual([copied.origin, copied.revision], ['data', shipped]);
    const header = JSON.parse(readFileSync(join(own('still'), 'preset.json'), 'utf8'));
    writeFileSync(
      join(own('still'), 'preset.json'),
      JSON.stringify({ ...header, name: 'My still' }),
    );
    const renamed = loadPreset('still');
    assert.equal(renamed.preset.name, 'My still');
    assert.notEqual(renamed.revision, shipped);
    const workflow = JSON.parse(readFileSync(join(own('still'), 'workflow.json'), 'utf8'));
    workflow['3'].inputs.denoise = 0.9;
    writeFileSync(join(own('still'), 'workflow.json'), JSON.stringify(workflow));
    assert.notEqual(loadPreset('still').revision, renamed.revision);
    assert.deepEqual(
      listPresets().map((one) => [one.preset.id, one.origin]),
      [['still', 'data'], ['ltxv-i2v', 'shipped'], ['ltxv-t2v', 'shipped']],
    );
  });

  it('lists a preset that cannot be used with what is wrong, and refuses to use it', async () => {
    mkdirSync(own('broken'), { recursive: true });
    writeFileSync(join(own('broken'), 'preset.json'), '{ "kind": "image", ');
    mkdirSync(own('halved'), { recursive: true });
    const header = {
      id: 'other',
      kind: 'image',
      backend: 'comfyui',
      workflow: 'w.json',
      inputs: { prompt: ['6', 'text'] },
    };
    writeFileSync(join(own('halved'), 'preset.json'), JSON.stringify(header));
    const problems = Object.fromEntries(
      listPresets().map((one) => [one.preset.id || one.folder.split('/').pop(), one.problems]),
    );
    assert.match(problems.broken[0].message, /^is not JSON/);
    assert.deepEqual(problems.other, [
      { path: 'id', message: 'must be the name of its folder, "halved"' },
      { path: 'workflow', message: 'w.json is not there' },
    ]);
    const status = await generateStatus({ fresh: true });
    const listed = status.presets.find((preset) => preset.id === 'other');
    assert.deepEqual(
      [listed.available, listed.reason],
      [false, 'id must be the name of its folder, "halved"'],
    );
    assert.deepEqual(status.defaults, { image: '', video: '' });
    const comfyui = status.backends.find((backend) => backend.id === 'comfyui');
    assert.deepEqual([comfyui.available, comfyui.makes], [false, []]);
    assert.match(comfyui.reason, /^Set COMFYUI_URL/);
    assert.deepEqual(status.backends.find((backend) => backend.id === 'standin').available, true);
    await assert.rejects(kit.plan(box, { prompt: 'x', preset: 'halved' }), {
      status: 422,
      message: 'There is no preset called “halved”',
    });
    await assert.rejects(kit.plan(box, { prompt: 'x', preset: 'other' }), {
      status: 422,
      message: 'The preset “other” cannot be used: id must be the name of its folder, "halved"',
    });
    await assert.rejects(kit.plan(box, { prompt: 'x' }), (err) => {
      assert.equal(err.status, 503);
      assert.match(err.message, /^Nothing is connected that can make a picture\. Set COMFYUI_URL/);
      return true;
    });
    await assert.rejects(kit.plan(box, { kind: 'video', prompt: 'x' }), (err) => {
      assert.equal(err.status, 503);
      assert.match(err.message, /^Nothing is connected that can make a video\. Set COMFYUI_URL/);
      return true;
    });
  });
});
