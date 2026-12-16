import { describe as suite, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TAKES,
  cleanGenerate,
  cleanTake,
  generateState,
  needsCard,
  playingTake,
  takeDuration,
  takeIsFor,
} from './index.js';
import { addTake } from './takes.js';
import { cardFor, madeFor } from './testkit.js';

const PICTURE = { kind: 'image', prompt: 'a foggy pine forest at dawn', seed: 12345 };
const block = (/** @type {any[]} */ takes, take = 0, over = {}) =>
  cleanGenerate({ ...PICTURE, ...over, takes, take });

suite('cleanTake', () => {
  it('reads the result of a job as a take', () => {
    const take = cleanTake(madeFor(PICTURE, { cached: true, note: 'x', clipId: 'c1' }));
    assert.deepEqual(take, {
      ...{ key: take.key, file: `/p/.nearedit/generate/${take.key}.png`, seed: 12345 },
      ...{ backend: 'comfyui', standIn: false, width: 1280, height: 720, duration: 0 },
      ...{ basis: 'comfyui|r1|1280x720|0f@0|', model: 'Test Diffusion 1', license: 'OpenRAIL' },
    });
    assert.equal(cleanTake(take).model, 'Test Diffusion 1');
  });

  it('needs a key and a file, and holds the rest to its shape', () => {
    const made = madeFor(PICTURE);
    assert.equal(cleanTake({ ...made, key: 'short' }), null);
    assert.equal(cleanTake({ ...made, file: '' }), null);
    assert.equal(cleanTake({ ...made, file: 'a\0b' }), null);
    assert.equal(cleanTake(null), null);
    const odd = cleanTake({
      ...{ key: made.key, file: 'x.png', seed: -1, backend: 'no good', standIn: 'yes' },
      ...{ width: 12.6, height: -3, duration: NaN, basis: 'a b', model: '  ', license: 5 },
    });
    assert.deepEqual(odd, {
      ...{ key: made.key, file: 'x.png', seed: 0, backend: '', standIn: false },
      ...{ width: 13, height: 0, duration: 0, basis: '' },
    });
  });
});

suite('addTake', () => {
  const card = cleanTake(cardFor(PICTURE));
  const first = cleanTake(madeFor(PICTURE));
  const second = cleanTake(madeFor({ ...PICTURE, seed: 2 }));

  it('lets a card stand in until there is a result, and never afterwards', () => {
    const empty = block([]);
    const carded = addTake(empty, card);
    assert.deepEqual([carded.takes, carded.take], [[card], 0]);
    const redrawn = cleanTake(cardFor({ ...PICTURE, prompt: 'a desert' }));
    assert.deepEqual(addTake(carded, redrawn).takes, [redrawn], 'a card replaces the card');
    const made = addTake(carded, first);
    assert.deepEqual([made.takes, made.take], [[first], 0], 'a result removes the card');
    assert.equal(addTake(made, card), made, 'a card never replaces a result');
  });

  it('keeps every result once, in its place, and plays the one that arrived', () => {
    const two = addTake(addTake(block([]), first), second);
    assert.deepEqual([two.takes, two.take], [[first, second], 1]);
    const again = addTake(two, { ...first, width: 640 });
    assert.deepEqual(
      [again.takes.map((take) => take.key), again.take],
      [[first.key, second.key], 0],
    );
    assert.equal(again.takes[0].width, 640);
  });

  it('makes room among the oldest when a clip holds as many as it may', () => {
    let full = block([]);
    for (let seed = 1; seed <= MAX_TAKES + 3; seed++)
      full = addTake(full, cleanTake(madeFor({ ...PICTURE, seed })));
    assert.equal(full.takes.length, MAX_TAKES);
    assert.equal(full.takes[0].seed, 4);
    assert.equal(full.take, MAX_TAKES - 1);
  });
});

suite('generateState', () => {
  it('says stand-in, ready or out of date', () => {
    assert.equal(generateState({ generate: block([]) }), 'standin');
    assert.equal(generateState({ generate: block([cardFor(PICTURE)]) }), 'standin');
    const ready = { generate: block([madeFor(PICTURE)]) };
    assert.equal(generateState(ready), 'ready');
    assert.equal(ready.generate.key, ready.generate.takes[0].key);
    const stale = { generate: block([madeFor(PICTURE)], 0, { prompt: 'a desert' }) };
    assert.equal(generateState(stale), 'stale');
    assert.notEqual(stale.generate.key, stale.generate.takes[0].key);
    assert.equal(generateState(stale), 'stale', 'asked twice');
    assert.equal(generateState({}), '');
    assert.equal(generateState(null), '');
  });

  it('judges the take that plays, not the others', () => {
    const takes = [madeFor(PICTURE), madeFor({ ...PICTURE, seed: 2 })];
    assert.equal(generateState({ generate: block(takes, 0) }), 'ready');
    assert.equal(generateState({ generate: block(takes, 1) }), 'stale');
    assert.equal(generateState({ generate: block(takes, 1, { seed: 2 }) }), 'ready');
  });

  it('knows a take by its key on its own basis', () => {
    const tall = madeFor(PICTURE, {
      basis: { backend: 'comfyui', revision: 'r1', width: 720, height: 1280 },
    });
    assert.equal(takeIsFor(PICTURE, cleanTake(tall)), true);
    assert.equal(takeIsFor({ ...PICTURE, negative: 'people' }, cleanTake(tall)), false);
    assert.equal(
      takeIsFor(PICTURE, { ...cleanTake(tall), basis: 'comfyui|r2|720x1280|0f@0|' }),
      false,
    );
  });

  it('says when a card shows another description, or is missing', () => {
    assert.equal(needsCard({ generate: block([]) }), true);
    assert.equal(needsCard({ generate: block([cardFor(PICTURE)]) }), false);
    assert.equal(needsCard({ generate: block([cardFor(PICTURE)], 0, { prompt: 'new' }) }), true);
    assert.equal(needsCard({ generate: block([madeFor(PICTURE)], 0, { prompt: 'new' }) }), false);
    assert.equal(needsCard({}), false);
  });
});

suite('the take that plays', () => {
  it('is the one the index names, with its length when it has one', () => {
    const video = { ...PICTURE, kind: 'video' };
    const generate = cleanGenerate({ ...video, takes: [cardFor(video), madeFor(video)], take: 1 });
    assert.equal(playingTake(generate).duration, 4);
    assert.equal(takeDuration({ generate }), 4);
    assert.equal(takeDuration({ generate: { ...generate, take: 0 } }), undefined, 'a card');
    assert.equal(playingTake(block([])), null);
    assert.equal(takeDuration({}), undefined);
    assert.equal(takeDuration({ generate: 'x' }), undefined);
  });
});
