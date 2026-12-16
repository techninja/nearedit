import { describe as suite, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  GENERATE_VERSION,
  MAX_SEED,
  basisText,
  checkGenerate,
  cleanBasis,
  cleanGenerate,
  describe,
  generateJobLabel,
  generateKey,
  generatedCredit,
  isGeneratedClip,
  isGeneratedCredit,
  newSeed,
} from './index.js';
import { cardFor, madeFor } from './testkit.js';

const PICTURE = { kind: 'image', prompt: 'a foggy pine forest at dawn', seed: 12345 };
const FULL = { ...PICTURE, negative: '', preset: '', settings: {}, start: '' };

suite('describe', () => {
  it('gives every field of a picture, in stored order, and nothing else', () => {
    const description = describe({ ...PICTURE, takes: [1], key: 'x', extra: true });
    assert.deepEqual(description, FULL);
    assert.deepEqual(Object.keys(description), [
      ...['kind', 'prompt', 'negative', 'preset', 'settings', 'seed', 'start'],
    ]);
  });

  it('reads a missing or unknown kind as a picture, and speech by its own fields', () => {
    assert.equal(describe({}).kind, 'image');
    assert.equal(describe({ kind: 'hologram' }).kind, 'image');
    assert.equal(describe(null).kind, 'image');
    const spoken = describe({
      kind: 'speech',
      text: 'Every edit starts with a cut.',
      voice: 'af_heart',
    });
    assert.deepEqual(spoken, {
      ...{ kind: 'speech', text: 'Every edit starts with a cut.', voice: 'af_heart' },
      ...{ speed: 1, engine: '' },
    });
    assert.equal(describe({ kind: 'speech', speed: 9 }).speed, 2);
    assert.equal(describe({ kind: 'speech', speed: 'fast' }).speed, 1);
  });

  it('keeps line breaks in a prompt and drops what cannot be seen', () => {
    const { prompt } = describe({ prompt: '  a forest\r\nat dawn\u0000​‮ ' });
    assert.equal(prompt, 'a forest\nat dawn');
    assert.equal(describe({ prompt: 'x'.repeat(5000) }).prompt.length, 4000);
    assert.equal(describe({ prompt: 42 }).prompt, '');
  });

  it('holds names, seeds, settings and the start picture to their shapes', () => {
    assert.equal(describe({ preset: '../etc' }).preset, '');
    assert.equal(describe({ preset: 'wan-t2v_2' }).preset, 'wan-t2v_2');
    assert.equal(describe({ seed: -4 }).seed, 0);
    assert.equal(describe({ seed: 2 ** 40 }).seed, MAX_SEED);
    assert.equal(describe({ seed: '77.6' }).seed, 78);
    assert.equal(describe({ start: null }).start, '');
    assert.equal(describe({ start: 'media/still.png' }).start, 'media/still.png');
    const settings = { steps: 30, sampler: 'euler', hires: true, bad: [1], deep: { a: 1 }, n: NaN };
    assert.deepEqual(describe({ settings }).settings, { hires: true, sampler: 'euler', steps: 30 });
    assert.deepEqual(describe({ settings: 'x' }).settings, {});
    const hostile = JSON.parse('{"__proto__": 1, "constructor": 2, "ok": 3}');
    assert.deepEqual(describe({ settings: hostile }).settings, { ok: 3 });
  });
});

suite('generateKey', () => {
  it('is the start of the SHA-256 of version, basis and the canonical description', () => {
    const basis = basisText({ backend: 'comfyui', revision: 'abc', width: 1280, height: 720 });
    assert.equal(basis, 'comfyui|abc|1280x720|0f@0|');
    const key = generateKey(FULL, basis);
    const json =
      '{"kind":"image","negative":"","preset":"","prompt":"a foggy pine forest at dawn",' +
      '"seed":12345,"settings":{},"start":""}';
    const text = `${GENERATE_VERSION}\n${basis}\n${json}`;
    assert.equal(key, createHash('sha256').update(text).digest('hex').slice(0, 20));
    assert.match(key, /^[0-9a-f]{20}$/);
  });

  it('changes with everything that decides the result, and with nothing else', () => {
    const basis = {
      backend: 'comfyui',
      revision: 'r',
      width: 1280,
      height: 720,
      frames: 81,
      fps: 16,
    };
    const base = generateKey(FULL, basisText(basis));
    const descriptions = [
      { ...FULL, prompt: 'a desert' },
      { ...FULL, negative: 'people' },
      { ...FULL, preset: 'still' },
      { ...FULL, seed: 12346 },
      { ...FULL, settings: { steps: 21 } },
      { ...FULL, start: 'a.png' },
      { ...FULL, kind: 'video' },
    ];
    const bases = [
      { ...basis, backend: 'command' },
      { ...basis, revision: 'r2' },
      { ...basis, width: 720 },
      { ...basis, height: 1280 },
      { ...basis, frames: 49 },
      { ...basis, fps: 24 },
      { ...basis, start: '2048-1700000000000' },
    ];
    const keys = [
      ...descriptions.map((description) => generateKey(description, basisText(basis))),
      ...bases.map((other) => generateKey(FULL, basisText(other))),
      generateKey(FULL, basisText(basis), GENERATE_VERSION + 1),
    ];
    assert.equal(new Set([base, ...keys]).size, keys.length + 1);
    const reordered = {
      start: '',
      seed: 12345,
      settings: {},
      preset: '',
      negative: '',
      ...PICTURE,
    };
    assert.equal(generateKey(reordered, basisText(basis)), base);
    const a = generateKey({ ...FULL, settings: { a: 1, b: 2 } }, '');
    assert.equal(generateKey({ ...FULL, settings: { b: 2, a: 1 } }, ''), a);
  });

  it('writes a basis as one safe line', () => {
    const basis = basisText({ backend: 'co mfy|ui', revision: 'x\ny', width: 12.4, fps: 29.97003 });
    assert.equal(basis, 'co_mfy_ui|x_y|12x0|0f@29.97|');
    assert.equal(cleanBasis(basis), basis);
    assert.equal(cleanBasis('has space'), '');
    assert.equal(cleanBasis(7), '');
    assert.equal(cleanBasis('x'.repeat(201)), '');
  });
});

suite('cleanGenerate', () => {
  it('fills a hand-written block and makes its key', () => {
    const block = cleanGenerate({ prompt: 'a forest' });
    assert.deepEqual(block, { ...FULL, prompt: 'a forest', seed: 0, key: '', takes: [], take: 0 });
    assert.equal(cleanGenerate(block), block, 'a clean block is returned itself');
    assert.equal(cleanGenerate('prompt'), null);
    assert.equal(cleanGenerate([]), null);
  });

  it('keeps usable takes once each, holds the index, and corrects the key', () => {
    const made = madeFor(PICTURE);
    const other = madeFor({ ...PICTURE, seed: 2 });
    const raw = {
      ...PICTURE,
      key: 'ffffffffffffffffffff',
      takes: [made, { key: 'nope', file: 'x' }, { ...made, file: 'again.png' }, null, other],
      take: 9,
    };
    const block = cleanGenerate(raw);
    assert.deepEqual(
      block.takes.map((take) => take.key),
      [made.key, other.key],
    );
    assert.equal(block.take, 1);
    assert.deepEqual(Object.keys(block.takes[0]), [
      ...['key', 'file', 'seed', 'backend', 'standIn', 'width', 'height', 'duration', 'basis'],
      ...['model', 'license'],
    ]);
    // The key is the description's, on the basis of the take that plays.
    assert.equal(block.key, generateKey(describe(PICTURE), other.basis));
    assert.notEqual(block.key, other.key, 'the description has another seed than that take');
    assert.equal(cleanGenerate({ ...raw, take: 0 }).key, made.key);
    assert.equal(cleanGenerate({ ...raw, take: -3 }).take, 0);
    assert.equal(cleanGenerate({ ...raw, take: 1.5 }).take, 0);
  });

  it('is checked for a validator: exactly what it writes, or the place that is not', () => {
    /** @type {[string, string][]} */
    const said = [];
    const report = (/** @type {string} */ path, /** @type {string} */ message) =>
      void said.push([path, message]);
    const block = cleanGenerate({ ...PICTURE, takes: [cardFor(PICTURE)] });
    checkGenerate(undefined, 'g', report);
    checkGenerate(block, 'g', report);
    assert.deepEqual(said, []);
    checkGenerate({ ...block, seed: '5' }, 'g', report);
    checkGenerate({ ...block, kind: 'film' }, 'g', report);
    checkGenerate({ ...block, key: '' }, 'g', report);
    checkGenerate({ ...block, takes: [{ ...block.takes[0], width: -1 }] }, 'g', report);
    checkGenerate('x', 'g', report);
    assert.deepEqual(
      said.map(([path]) => path),
      ['g.seed', 'g.kind', 'g.key', 'g.takes[0].width', 'g'],
    );
  });
});

suite('generated clips and their credit', () => {
  it('knows a generated clip by its block', () => {
    assert.equal(isGeneratedClip({ generate: cleanGenerate(PICTURE) }), true);
    assert.equal(isGeneratedClip({ generate: { kind: 'film' } }), false);
    assert.equal(isGeneratedClip({}), false);
    assert.equal(isGeneratedClip(null), false);
  });

  it('names the model and says it was generated', () => {
    const credit = generatedCredit({ kind: 'video', model: 'Wan 2.1', license: 'Apache 2.0' });
    assert.deepEqual(credit, {
      ...{ title: 'AI-generated video', creator: 'Wan 2.1', provider: 'generated' },
      license: 'Apache 2.0',
    });
    assert.equal(isGeneratedCredit(credit), true);
    assert.equal(isGeneratedCredit({ title: 'A photo', provider: 'openverse' }), false);
    assert.deepEqual(generatedCredit({ kind: 'image' }), {
      ...{ title: 'AI-generated picture', provider: 'generated' },
    });
    assert.equal(generatedCredit({ kind: 'speech', model: 'Kokoro' }).title, 'AI-generated voice');
  });

  it('names the job of a description the same on both sides', () => {
    const forest = {
      prompt: 'a foggy pine forest at dawn, wide shot, long lens\nsecond line',
      seed: 7,
    };
    assert.equal(
      generateJobLabel(forest),
      'Generate picture: a foggy pine forest at dawn, wide shot, (seed 7)',
    );
    assert.equal(
      generateJobLabel({ kind: 'video', prompt: 'a fox' }),
      'Generate video: a fox (seed 0)',
    );
    assert.equal(
      generateJobLabel({ kind: 'speech', text: 'Hello there.' }),
      'Generate speech: Hello there.',
    );
  });

  it('draws seeds a generator takes', () => {
    for (let i = 0; i < 50; i++) {
      const seed = newSeed();
      assert.ok(Number.isInteger(seed) && seed >= 1 && seed <= MAX_SEED);
    }
  });
});
