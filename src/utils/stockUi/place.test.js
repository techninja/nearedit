import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createClip, validateEdl } from '#utils/edl/index.js';
import { deepFreeze, testClip, testEdl } from '#utils/edl/testkit.js';
import { matchingPreset } from '#utils/inspector/kenBurns.js';
import { MOVES, STILL_SECONDS, nextMove, placePicture, trackAbovePicture } from './place.js';

const SOURCE = {
  ...{ provider: 'openverse', id: 'abc', title: 'Foggy forest', creator: 'A. Person' },
  ...{ pageUrl: 'https://example.org/p/1', license: 'cc-by-4.0' },
};
const picture = (name = 'openverse-abc.jpg', source = SOURCE) => ({
  ...{ filename: name, filePath: `/project/stock/${name}`, type: 'image' },
  ...{ width: 4000, height: 2667, source },
});
const title = (id, start, end) =>
  createClip({
    ...{ clipId: id, timelineStart: start, timelineEnd: end, sourceIn: 0, sourceOut: end - start },
    text: { content: 'A title' },
  });
const names = (edl) => edl.tracks.filter((track) => track.type === 'video').map((t) => t.trackId);
const trackOf = (edl, clipId) =>
  edl.tracks.find((track) => track.clips.some((clip) => clip.clipId === clipId));
const clipOf = (edl, clipId) => trackOf(edl, clipId).clips.find((clip) => clip.clipId === clipId);

describe('placing a found picture', () => {
  it('goes on a new track above the footage, for five seconds, with a move and its credit', () => {
    const edl = deepFreeze(testEdl({ v1: [testClip('talk', 0, 60)] }));
    const placed = placePicture(edl, picture(), { time: 10 });
    assert.ok(placed.clipId);
    assert.deepEqual(validateEdl(placed.edl).problems, []);
    assert.deepEqual([placed.start, placed.end], [10, 10 + STILL_SECONDS]);
    assert.deepEqual(names(placed.edl).slice(1), ['v1'], 'the new track is above the footage');
    assert.equal(trackOf(placed.edl, placed.clipId).trackId, names(placed.edl)[0]);
    const clip = clipOf(placed.edl, placed.clipId);
    assert.equal(clip.sourceFile, '/project/stock/openverse-abc.jpg');
    assert.equal(clip.credit.title, 'Foggy forest');
    assert.equal(clip.label, 'Foggy forest', 'named by its title, not by its file');
    assert.equal(clip.credit.license, 'cc-by-4.0');
    assert.equal(clip.credit.url, 'https://example.org/p/1');
    assert.equal(clip.transform.kenBurns.enabled, true);
    assert.equal(matchingPreset(clip.transform.kenBurns, placed.edl.resolution), 'zoom-in');
    assert.equal(placed.move, 'zoom-in');
    assert.equal(clipOf(placed.edl, 'talk').timelineEnd, 60, 'the footage is left alone');
  });

  it('changes the direction of the move from one picture to the next', () => {
    let edl = testEdl({ v1: [testClip('talk', 0, 60)] });
    const moves = [];
    for (let i = 0; i < 5; i++) {
      const placed = placePicture(edl, picture(`p${i}.jpg`), { time: i * STILL_SECONDS });
      moves.push(placed.move);
      edl = placed.edl;
    }
    assert.deepEqual(moves, [...MOVES, MOVES[0]]);
    assert.equal(names(edl).length, 2, 'they share the one track above the footage');
    // A picture put between two others takes neither neighbour's move.
    const between = testEdl({ v1: [] });
    const first = placePicture(between, picture('a.jpg'), { time: 0 }).edl;
    const third = placePicture(first, picture('c.jpg'), { time: 10, move: 'pan-left' }).edl;
    assert.equal(
      nextMove(third, 5),
      'zoom-out',
      'after zoom-in comes pan-left — taken by the next',
    );
  });

  it('uses the lowest free track where nothing shows, and stays under titles', () => {
    const empty = testEdl({ v1: [] });
    const onBase = placePicture(empty, picture(), { time: 3 });
    assert.equal(trackOf(onBase.edl, onBase.clipId).trackId, 'v1');
    assert.equal(names(onBase.edl).length, 1);
    // A title over the whole talk: the picture goes between the talk and the title.
    const titled = testEdl({ v2: [title('t', 0, 60)], v1: [testClip('talk', 0, 60)] });
    const under = placePicture(titled, picture(), { time: 10 });
    assert.deepEqual(
      names(under.edl).filter((id) => ['v1', 'v2'].includes(id)),
      ['v2', 'v1'],
    );
    assert.equal(names(under.edl).indexOf(trackOf(under.edl, under.clipId).trackId), 1);
    // A second picture over the first one goes above it.
    const twice = placePicture(under.edl, picture('b.jpg'), { time: 12 });
    const order = names(twice.edl);
    assert.ok(
      order.indexOf(trackOf(twice.edl, twice.clipId).trackId) <
        order.indexOf(trackOf(twice.edl, under.clipId).trackId),
    );
    assert.deepEqual(validateEdl(twice.edl).problems, []);
  });

  it('skips a locked track and takes a free one that is there', () => {
    const edl = testEdl({ v2: [], v1: [testClip('talk', 0, 60)] });
    assert.equal(trackAbovePicture(edl, { timelineStart: 5, timelineEnd: 10 }).trackId, 'v2');
    const locked = {
      ...edl,
      tracks: edl.tracks.map((t) => (t.trackId === 'v2' ? { ...t, locked: true } : t)),
    };
    const target = trackAbovePicture(locked, { timelineStart: 5, timelineEnd: 10 });
    assert.notEqual(target.trackId, 'v2');
    assert.equal(names(target.edl).length, 3);
  });

  it('goes where it was dropped, and refuses what is not a picture', () => {
    const edl = testEdl({ v2: [], v1: [testClip('talk', 0, 60)] });
    const dropped = placePicture(edl, picture(), { time: 20, trackId: 'v1', duration: 8 });
    assert.equal(trackOf(dropped.edl, dropped.clipId).trackId, 'v1');
    assert.equal(dropped.end - dropped.start, 8);
    const not = placePicture(edl, { filePath: '/a.mp3', type: 'audio' }, { time: 0 });
    assert.equal(not.clipId, '');
    assert.equal(not.edl, edl);
    assert.equal(placePicture(edl, null).edl, edl);
  });
});
