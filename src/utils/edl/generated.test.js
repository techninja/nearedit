import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardFor, madeFor } from '#utils/generate/testkit.js';
import { FOREST, empty, made, placed } from './generatedFixture.js';
import {
  attachTake,
  generateState,
  generatedClips,
  insertGenerated,
  isGeneratedClip,
  newClipIds,
  toggleTrackLock,
  updateGenerate,
} from './index.js';
import { assertValid, clipOf } from './testkit.js';

describe('insertGenerated', () => {
  it('puts a described clip at the end of the footage track, as a placeholder', () => {
    const { edl, id } = placed();
    const clip = clipOf(assertValid(edl), id);
    assert.equal(edl.tracks.find((track) => track.clips.includes(clip)).trackId, 'v1');
    assert.deepEqual([clip.timelineStart, clip.timelineEnd, clip.sourceIn], [4, 9, 0]);
    assert.deepEqual([clip.sourceFile, clip.placeholder], ['', true]);
    assert.equal(clip.label, 'a foggy pine forest at dawn, wide shot');
    assert.deepEqual(clip.generate, {
      ...{ kind: 'image', prompt: FOREST.prompt, negative: '', preset: '', settings: {} },
      ...{ seed: 12345, start: '', key: '', takes: [], take: 0 },
    });
    assert.equal(generateState(clip), 'standin');
    assert.equal(isGeneratedClip(clip), true);
    assert.deepEqual(
      generatedClips(edl).map((ref) => ref.clip.clipId),
      [id],
    );
  });

  it('gives a still a gentle move, a video none, and draws a seed when none is given', () => {
    const still = placed({ prompt: 'x' });
    const clip = clipOf(still.edl, still.id);
    const { enabled, startScale, endScale } = clip.transform.kenBurns;
    assert.deepEqual([enabled, startScale, endScale], [true, 1, 1.08]);
    assert.ok(clip.generate.seed >= 1);
    const video = placed({ kind: 'video', prompt: 'x', seed: 0 });
    assert.equal(clipOf(video.edl, video.id).transform.kenBurns.enabled, false);
    assert.equal(clipOf(video.edl, video.id).generate.seed, 0, 'a seed that was given stays');
  });

  it('honours time, duration and track, and opens a gap when asked to ripple', () => {
    const { edl, id } = placed(FOREST, { time: 1, duration: 2.5, trackId: 'v2' });
    const clip = clipOf(assertValid(edl), id);
    assert.deepEqual([clip.timelineStart, clip.timelineEnd], [1, 3.5]);
    assert.ok(edl.tracks.find((track) => track.trackId === 'v2').clips.includes(clip));
    const rippled = placed(FOREST, { time: 2, duration: 3, ripple: true });
    assertValid(rippled.edl);
    const pieces = rippled.edl.tracks.find((track) => track.trackId === 'v1').clips;
    assert.deepEqual(
      pieces.map((piece) => [piece.timelineStart, piece.timelineEnd]),
      [
        [0, 2],
        [2, 5],
        [5, 7],
      ],
    );
    const locked = toggleTrackLock(empty(), 'v1');
    const elsewhere = insertGenerated(locked, FOREST);
    assert.equal(clipOf(elsewhere, newClipIds(locked, elsewhere)[0]).timelineStart, 0, 'on v2');
  });

  it('is ordinary media from the first moment when its card comes along', () => {
    const before = empty();
    const edl = insertGenerated(before, FOREST, { take: cardFor(FOREST) });
    const clip = clipOf(assertValid(edl), newClipIds(before, edl)[0]);
    assert.match(clip.sourceFile, /\.nearedit\/generate\/[0-9a-f]{20}\.png$/);
    assert.deepEqual(
      [clip.placeholder, generateState(clip), clip.credit],
      [false, 'standin', undefined],
    );
    assert.equal(clip.generate.key, clip.generate.takes[0].key);
  });

  it('puts narration on an audio track, described by its text and voice', () => {
    const before = empty();
    const edl = insertGenerated(before, {
      kind: 'speech',
      text: 'Every edit starts with a cut.',
      voice: 'af_heart',
    });
    const clip = clipOf(assertValid(edl), newClipIds(before, edl)[0]);
    assert.equal(edl.tracks.find((track) => track.clips.includes(clip)).type, 'audio');
    assert.equal(clip.generate.voice, 'af_heart');
    assert.equal(clip.label, 'Every edit starts with a cut.');
    assert.equal(Object.hasOwn(clip.generate, 'seed'), false);
  });
});

describe('updateGenerate', () => {
  it('changes the description; the take keeps playing and the clip is out of date', () => {
    const { edl, id } = made();
    const next = assertValid(updateGenerate(edl, id, { prompt: 'a desert', negative: 'people' }));
    const clip = clipOf(next, id);
    assert.deepEqual([clip.generate.prompt, clip.generate.negative], ['a desert', 'people']);
    assert.equal(clip.sourceFile, clipOf(edl, id).sourceFile);
    assert.equal(generateState(clip), 'stale');
    assert.equal(clip.label, 'a desert', 'the label follows while it was the prompt');
    assert.notEqual(clip.generate.key, clip.generate.takes[0].key);
    assert.equal(
      updateGenerate(next, id, { prompt: 'a desert' }),
      next,
      'no change, same document',
    );
    const back = updateGenerate(next, id, { prompt: FOREST.prompt, negative: '' });
    assert.equal(
      generateState(clipOf(back, id)),
      'ready',
      'the same description: its take is found',
    );
  });

  it('merges settings by name, leaves what it cannot use, and a locked track alone', () => {
    const { edl, id } = made();
    const set = updateGenerate(edl, id, { settings: { steps: 30, cfg: 5 }, preset: 'still' });
    assert.deepEqual(clipOf(set, id).generate.settings, { cfg: 5, steps: 30 });
    const unset = updateGenerate(set, id, { settings: { cfg: null, sampler: 'euler' } });
    assert.deepEqual(clipOf(unset, id).generate.settings, { sampler: 'euler', steps: 30 });
    const odd = {
      prompt: 7,
      seed: 'many',
      preset: '../x',
      settings: 'x',
      key: 'ffffffffffffffffffff',
      takes: [],
    };
    assert.equal(updateGenerate(unset, id, odd), unset);
    assert.equal(
      clipOf(updateGenerate(unset, id, { preset: '', start: null }), id).generate.preset,
      '',
    );
    assert.equal(
      updateGenerate(toggleTrackLock(edl, 'v1'), id, { prompt: 'x' }).tracks[1].clips[1],
      clipOf(edl, id),
    );
    assert.equal(updateGenerate(edl, 'film', { prompt: 'x' }), edl);
    assert.equal(updateGenerate(edl, id, null), edl);
  });

  it('turns a still into a video and back, but never into speech', () => {
    const { edl, id } = made();
    const video = updateGenerate(edl, id, { kind: 'video', start: clipOf(edl, id).sourceFile });
    assert.equal(clipOf(video, id).generate.kind, 'video');
    assert.equal(generateState(clipOf(video, id)), 'stale');
    assert.equal(updateGenerate(edl, id, { kind: 'speech' }), edl);
  });

  it('finds the take of an earlier seed again', () => {
    const { edl, id } = made();
    const reseeded = updateGenerate(edl, id, { seed: 2 });
    const two = attachTake(reseeded, madeFor({ ...FOREST, seed: 2 }));
    assert.deepEqual([clipOf(two, id).generate.take, generateState(clipOf(two, id))], [1, 'ready']);
    const back = updateGenerate(two, id, { seed: 12345 });
    assert.deepEqual(
      [clipOf(back, id).generate.take, generateState(clipOf(back, id))],
      [0, 'ready'],
    );
    assert.equal(clipOf(back, id).sourceFile, clipOf(edl, id).sourceFile);
  });
});
