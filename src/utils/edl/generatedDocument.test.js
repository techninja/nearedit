import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { madeFor } from '#utils/generate/testkit.js';
import { FOREST, carded, empty, made, placed } from './generatedFixture.js';
import {
  copyClips,
  duplicateClips,
  fromSavedDocument,
  generateNeeds,
  generateState,
  generatedClips,
  moveClips,
  normalizeEdl,
  pasteClips,
  slipClip,
  splitClips,
  toSavedDocument,
  trimClipEnd,
  updateClip,
  updateGenerate,
  validateEdl,
} from './index.js';
import { assertValid, clipOf } from './testkit.js';

describe('a generated clip in a document', () => {
  it('cannot have its block or its file written by updateClip', () => {
    const { edl, id } = made();
    const patch = { generate: { prompt: 'hacked' }, sourceFile: '/media/other.png', label: 'Mine' };
    const next = assertValid(updateClip(edl, id, patch));
    assert.equal(clipOf(next, id).generate, clipOf(edl, id).generate);
    assert.equal(clipOf(next, id).sourceFile, clipOf(edl, id).sourceFile);
    assert.equal(clipOf(next, id).label, 'Mine');
    assert.equal(
      updateClip(edl, 'film', { generate: { prompt: 'x' } }),
      edl,
      'nor given to another clip',
    );
  });

  it('keeps its block through split, trim, slip, move, copy, paste and duplicate', () => {
    const { edl, id } = made();
    const block = clipOf(edl, id).generate;
    const split = assertValid(splitClips(edl, 6));
    const halves = split.tracks.find((track) => track.trackId === 'v1').clips.slice(1);
    assert.deepEqual(
      halves.map((half) => half.generate),
      [block, block],
    );
    assert.deepEqual(
      halves.map((half) => half.credit.provider),
      ['generated', 'generated'],
    );
    const edits = [
      trimClipEnd(edl, id, 7),
      slipClip(edl, id, 1),
      moveClips(edl, [id], { delta: 3 }),
      duplicateClips(edl, [id]),
      pasteClips(edl, copyClips(edl, [id]), { time: 20 }),
    ];
    for (const after of edits) {
      assertValid(after);
      const clips = generatedClips(after).map((ref) => ref.clip);
      assert.ok(clips.length >= 1);
      for (const clip of clips) assert.deepEqual(clip.generate, block);
    }
  });

  it('is saved and read back as it is', () => {
    const { edl, id } = made();
    const saved = JSON.parse(JSON.stringify(toSavedDocument(edl, { zoom: 2 })));
    const read = fromSavedDocument(saved).edl;
    assert.deepEqual(read, edl);
    assert.equal(generateState(clipOf(read, id)), 'ready');
    assert.equal(normalizeEdl(edl).tracks[1].clips[1].generate, clipOf(edl, id).generate);
  });

  it('is repaired on the way in: the file is the playing take’s, the key is made', () => {
    const take = madeFor(FOREST);
    const raw = {
      ...{ fps: 30, resolution: '1280x720' },
      tracks: [
        {
          type: 'video',
          clips: [
            {
              timelineStart: 0,
              timelineEnd: 5,
              sourceFile: 'wrong.png',
              generate: { ...FOREST, takes: [take], junk: 1 },
            },
            {
              timelineStart: 5,
              timelineEnd: 8,
              sourceFile: 'left.png',
              generate: { prompt: 'no take yet' },
            },
            { timelineStart: 8, timelineEnd: 9, sourceFile: 'a.png', generate: 'nonsense' },
            { timelineStart: 9, timelineEnd: 12, generate: FOREST, music: { song: {} } },
          ],
        },
      ],
    };
    const edl = assertValid(normalizeEdl(raw));
    const [first, second, third, fourth] = edl.tracks[0].clips;
    assert.deepEqual([first.sourceFile, first.placeholder], [take.file, false]);
    assert.equal(first.generate.key, take.key);
    assert.equal(first.generate.junk, undefined);
    assert.deepEqual([second.sourceFile, second.placeholder], ['', true]);
    assert.deepEqual([third.generate, third.sourceFile], [undefined, 'a.png']);
    assert.equal(fourth.generate, undefined, 'a music clip is not also generated');
  });

  it('is refused by the validator when block and clip disagree', () => {
    const { edl, id } = made();
    const broken = (/** @type {any} */ change) => ({
      ...edl,
      tracks: edl.tracks.map((track) => ({
        ...track,
        clips: track.clips.map((clip) =>
          clip.clipId === id ? { ...clip, ...change(clip) } : clip,
        ),
      })),
    });
    const paths = (/** @type {any} */ doc) =>
      validateEdl(doc).problems.map((problem) => problem.path);
    assert.deepEqual(paths(broken(() => ({ sourceFile: '/media/other.png' }))), [
      'tracks[1].clips[1].sourceFile',
    ]);
    assert.deepEqual(
      paths(broken((/** @type {any} */ clip) => ({ generate: { ...clip.generate, seed: -1 } }))),
      ['tracks[1].clips[1].generate.seed'],
    );
    const both = paths(
      broken(() => ({ web: { recipe: { url: 'https://x.example' }, key: '', title: '' } })),
    );
    assert.ok(both.includes('tracks[1].clips[1].generate'));
  });
});

describe('generateNeeds', () => {
  it('lists what to ask the server for, with the timeline’s shape and the clip’s length', () => {
    const { edl, id } = placed();
    assert.deepEqual(generateNeeds(edl), [
      {
        ...{ clipId: id, trackId: 'v1', state: 'standin', card: true },
        generate: { ...FOREST, negative: '', preset: '', settings: {}, start: '' },
        ...{ width: 1280, height: 720, fps: 30, seconds: 5 },
      },
    ]);
    const withCard = carded();
    assert.deepEqual(
      generateNeeds(withCard.edl).map((need) => [need.state, need.card]),
      [['standin', false]],
    );
    const ready = made();
    assert.deepEqual(generateNeeds(ready.edl), []);
    const stale = updateGenerate(ready.edl, ready.id, { prompt: 'a desert' });
    assert.deepEqual(
      generateNeeds(stale).map((need) => [need.state, need.card, need.generate.prompt]),
      [['stale', false, 'a desert']],
    );
    assert.deepEqual(generateNeeds(empty()), []);
  });
});
