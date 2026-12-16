import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardFor, madeFor } from '#utils/generate/testkit.js';
import { FOREST, carded, empty, made, placed } from './generatedFixture.js';
import {
  addMarker,
  attachTake,
  chooseTake,
  generateState,
  insertGenerated,
  newClipIds,
  normalizeEdl,
  removeTake,
  setCredit,
  splitClips,
  toggleTrackLock,
  trimClipEnd,
  updateGenerate,
} from './index.js';
import { assertValid, clipOf, deepFreeze } from './testkit.js';

const FOX = { kind: 'video', prompt: 'a fox running through fresh snow', seed: 5 };
const SAID = { kind: 'speech', text: 'Every edit starts with a cut.', voice: 'af_heart' };
const span = (/** @type {any} */ clip) => [
  clip.timelineStart,
  clip.timelineEnd,
  clip.sourceIn,
  clip.sourceOut,
];

describe('attachTake', () => {
  it('gives a finished take to the clip it is for: it plays, and carries its credit', () => {
    const { edl, id } = carded();
    const take = madeFor(FOREST);
    const next = assertValid(attachTake(edl, take));
    const clip = clipOf(next, id);
    assert.deepEqual(
      [clip.sourceFile, clip.placeholder, generateState(clip)],
      [take.file, false, 'ready'],
    );
    assert.deepEqual(
      clip.generate.takes.map((one) => one.standIn),
      [false],
      'the card is gone',
    );
    assert.deepEqual(clip.credit, {
      ...{ title: 'AI-generated picture', creator: 'Test Diffusion 1', provider: 'generated' },
      license: 'OpenRAIL',
    });
    assert.equal(attachTake(next, take), next, 'attached twice: nothing changes');
    assert.equal(attachTake(next, { ...take, cached: true }), next);
  });

  it('is shared by clips with the same description, also on a locked track', () => {
    const one = placed();
    const two = insertGenerated(one.edl, FOREST, { trackId: 'v2', time: 1 });
    const [other] = newClipIds(one.edl, two);
    const locked = deepFreeze(toggleTrackLock(two, 'v2'));
    const next = assertValid(attachTake(locked, madeFor(FOREST)));
    assert.equal(generateState(clipOf(next, one.id)), 'ready');
    assert.equal(generateState(clipOf(next, other)), 'ready');
    assert.equal(next.tracks[2], locked.tracks[2], 'the sound is untouched');
  });

  it('leaves a clip alone whose description is another — unless the job was asked for it', () => {
    const { edl, id } = made();
    const edited = deepFreeze(updateGenerate(edl, id, { prompt: 'a desert' }));
    const late = madeFor({ ...FOREST, seed: 99 });
    assert.equal(attachTake(edited, late), edited, 'for nobody');
    const kept = assertValid(attachTake(edited, { ...late, clipId: id }));
    const clip = clipOf(kept, id);
    assert.deepEqual(
      [clip.generate.takes.length, clip.generate.take, clip.sourceFile],
      [2, 1, late.file],
    );
    assert.equal(generateState(clip), 'stale', 'the work is kept, and it says it is out of date');
    assert.equal(attachTake(edited, { ...late, clipId: id, kind: 'speech' }), edited);
    assert.equal(attachTake(edited, { ...late, key: 'nope' }), edited);
    assert.equal(attachTake(edited, null), edited);
  });

  it('lets a card stand in for a clip nothing was generated for, and for no other', () => {
    const bare = placed();
    const first = attachTake(bare.edl, cardFor(FOREST));
    assert.equal(generateState(clipOf(first, bare.id)), 'standin');
    const edited = updateGenerate(first, bare.id, { prompt: 'a desert' });
    const redrawn = cardFor({ ...FOREST, prompt: 'a desert' });
    const again = assertValid(attachTake(edited, redrawn));
    assert.deepEqual(
      clipOf(again, bare.id).generate.takes.map((one) => one.key),
      [redrawn.key],
    );
    const ready = made();
    assert.equal(
      attachTake(ready.edl, cardFor(FOREST)),
      ready.edl,
      'a card never replaces a result',
    );
  });

  it('never replaces a credit somebody wrote, and takes its own back with the take', () => {
    const { edl, id } = carded();
    const mine = { title: 'Forest', creator: 'Me', license: 'cc-by-4.0' };
    const credited = attachTake(setCredit(edl, [id], mine), madeFor(FOREST));
    assert.deepEqual(clipOf(credited, id).credit, mine);
    const ready = made();
    const none = assertValid(removeTake(ready.edl, ready.id, 0));
    assert.deepEqual(
      [clipOf(none, ready.id).credit, clipOf(none, ready.id).sourceFile],
      [undefined, ''],
    );
    const bare = carded();
    const unnamed = attachTake(bare.edl, madeFor(FOREST, { model: '', license: '' }));
    assert.deepEqual(
      clipOf(unnamed, bare.id).credit,
      { title: 'AI-generated picture', provider: 'generated' },
      'generated is said also when the model is not known',
    );
  });
});

describe('a take with a length', () => {
  /** A video clip of `seconds` with its card, then its take of 4 s. */
  const filmed = (seconds = 5) => {
    const { edl, id } = placed(FOX, { duration: seconds });
    return { edl: deepFreeze(attachTake(edl, cardFor(FOX))), id };
  };

  it('bounds the clip: a longer one is cut to what was made, a shorter one keeps its length', () => {
    const long = filmed(5);
    assert.deepEqual(span(clipOf(long.edl, long.id)), [4, 9, 0, 5], 'a card has any length');
    const cut = assertValid(attachTake(long.edl, madeFor(FOX)), { sourceDurations: {} });
    assert.deepEqual(span(clipOf(cut, long.id)), [4, 8, 0, 4]);
    const short = filmed(2);
    const same = assertValid(attachTake(short.edl, madeFor(FOX)));
    assert.deepEqual(span(clipOf(same, short.id)), [4, 6, 0, 2]);
    assert.equal(
      trimClipEnd(same, short.id, 10).tracks[1].clips[1].timelineEnd,
      8,
      'trim stops at the take’s end',
    );
    const off = attachTake(short.edl, madeFor(FOX, { duration: 3.9667 }));
    assert.deepEqual(span(clipOf(assertValid(off), short.id)), [4, 6, 0, 2]);
  });

  it('keeps the windows of a clip that was cut while it was a card', () => {
    const { edl, id } = filmed(5);
    const split = splitClips(edl, 6);
    const [, first, second] = split.tracks[1].clips;
    const next = assertValid(attachTake(split, madeFor(FOX)));
    assert.deepEqual(span(clipOf(next, first.clipId)), [4, 6, 0, 2]);
    assert.deepEqual(
      span(clipOf(next, second.clipId)),
      [6, 8, 2, 4],
      'the second half plays on from 2 s',
    );
    assert.equal(first.clipId, id);
  });

  it('is followed by a clip that showed the whole of what it played', () => {
    const { edl, id } = filmed(5);
    const first = attachTake(edl, madeFor(FOX));
    const longer = madeFor({ ...FOX, seed: 6 }, { duration: 6 });
    const grown = assertValid(attachTake(updateGenerate(first, id, { seed: 6 }), longer));
    assert.deepEqual(span(clipOf(grown, id)), [4, 10, 0, 6]);
    const trimmed = trimClipEnd(first, id, 7);
    const kept = attachTake(updateGenerate(trimmed, id, { seed: 6 }), longer);
    assert.deepEqual(span(clipOf(kept, id)), [4, 7, 0, 3], 'a trimmed clip keeps its window');
    const reread = normalizeEdl(JSON.parse(JSON.stringify(grown)));
    assert.deepEqual(span(clipOf(reread, id)), [4, 10, 0, 6]);
    const stretched = JSON.parse(JSON.stringify(grown));
    stretched.tracks[1].clips[1].timelineEnd = 30;
    assert.equal(
      clipOf(normalizeEdl(stretched), id).timelineEnd,
      10,
      'a document cannot hold more than the take',
    );
  });

  it('takes its length for narration, and moves what follows when asked to ripple', () => {
    const before = empty();
    const placedAt = insertGenerated(before, SAID, { time: 0, duration: 3, trackId: 'a1' });
    const [id] = newClipIds(before, placedAt);
    const estimate = cardFor(SAID, {
      file: '/p/.nearedit/generate/card.wav',
      duration: 3,
      width: 0,
      height: 0,
    });
    const waiting = deepFreeze(addMarker(attachTake(placedAt, estimate), 5, 'after'));
    assert.deepEqual(span(clipOf(waiting, id)), [0, 3, 0, 3]);
    const sound = () => waiting.tracks.find((track) => track.trackId === 'a1').clips;
    assert.deepEqual(
      sound()
        .map((clip) => clip.clipId)
        .includes('sound'),
      true,
    );
    const spoken = madeFor(SAID, { duration: 6.4, width: 0, height: 0, backend: 'kokoro' });
    const stays = assertValid(attachTake(waiting, spoken));
    assert.deepEqual(span(clipOf(stays, id)), [0, 6.4, 0, 6.4]);
    assert.equal(clipOf(stays, 'film').timelineStart, 0, 'without ripple the rest stays');
    assert.equal(clipOf(stays, id).credit.title, 'AI-generated voice');
    const moved = assertValid(attachTake(waiting, spoken, { ripple: true }));
    assert.deepEqual(span(clipOf(moved, id)), [0, 6.4, 0, 6.4]);
    assert.equal(clipOf(moved, 'film').timelineStart, 0, 'what began before its old end stays');
    assert.equal(moved.markers[0].time, 5 + 3.4);
    const later = insertGenerated(waiting, FOREST, { time: 4 });
    const pushed = attachTake(later, spoken, { ripple: true });
    assert.equal(clipOf(pushed, newClipIds(waiting, later)[0]).timelineStart, 7.4);
  });
});

describe('chooseTake and removeTake', () => {
  /** A still with three takes: seeds 12345, 2 and 3; the last plays. */
  const three = () => {
    const start = made();
    const { id } = start;
    let { edl } = start;
    for (const seed of [2, 3])
      edl = attachTake(updateGenerate(edl, id, { seed }), madeFor({ ...FOREST, seed }));
    return { edl: deepFreeze(edl), id };
  };

  it('plays another take; the description’s seed follows it', () => {
    const { edl, id } = three();
    assert.deepEqual([clipOf(edl, id).generate.take, clipOf(edl, id).generate.seed], [2, 3]);
    const chosen = assertValid(chooseTake(edl, id, 0));
    const clip = clipOf(chosen, id);
    assert.deepEqual(
      [clip.generate.take, clip.generate.seed, generateState(clip)],
      [0, 12345, 'ready'],
    );
    assert.equal(clip.sourceFile, clip.generate.takes[0].file);
    assert.equal(clip.generate.takes.length, 3, 'every take is kept');
    for (const index of [0, 7, -1, 1.5, NaN]) assert.equal(chooseTake(chosen, id, index), chosen);
    assert.equal(chooseTake(toggleTrackLock(edl, 'v1'), id, 0).tracks[1].clips[1], clipOf(edl, id));
    assert.equal(chooseTake(edl, 'film', 0), edl);
  });

  it('says out of date for a take of another prompt', () => {
    const { edl, id } = made();
    const edited = updateGenerate(edl, id, { prompt: 'a desert' });
    const two = attachTake(edited, madeFor({ ...FOREST, prompt: 'a desert' }));
    assert.equal(generateState(clipOf(two, id)), 'ready');
    const back = chooseTake(two, id, 0);
    assert.equal(generateState(clipOf(back, id)), 'stale');
    assert.equal(clipOf(back, id).generate.prompt, 'a desert');
  });

  it('removes a take and keeps playing: the next one, or the one before', () => {
    const { edl, id } = three();
    const files = clipOf(edl, id).generate.takes.map((take) => take.file);
    const first = assertValid(removeTake(edl, id, 0));
    assert.deepEqual(
      [clipOf(first, id).generate.take, clipOf(first, id).sourceFile],
      [1, files[2]],
    );
    const last = assertValid(removeTake(edl, id, 2));
    assert.deepEqual([clipOf(last, id).generate.take, clipOf(last, id).sourceFile], [1, files[1]]);
    const middle = removeTake(chooseTake(edl, id, 1), id, 1);
    assert.deepEqual(
      [clipOf(middle, id).generate.take, clipOf(middle, id).sourceFile],
      [1, files[2]],
    );
    for (const index of [3, -1, 0.5]) assert.equal(removeTake(edl, id, index), edl);
    assert.equal(removeTake(toggleTrackLock(edl, 'v1'), id, 0).tracks[1].clips[1], clipOf(edl, id));
  });

  it('leaves a placeholder when the last take goes, until a card stands in again', () => {
    const { edl, id } = made();
    const none = assertValid(removeTake(edl, id, 0));
    const clip = clipOf(none, id);
    assert.deepEqual(
      [clip.sourceFile, clip.placeholder, clip.generate.key, generateState(clip)],
      ['', true, '', 'standin'],
    );
    const again = attachTake(none, cardFor(FOREST));
    assert.equal(clipOf(again, id).placeholder, false);
  });
});
