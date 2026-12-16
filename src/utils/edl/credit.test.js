import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachCredits,
  copyClips,
  credits,
  duplicateClips,
  fromSavedDocument,
  insertMedia,
  moveClips,
  newClipIds,
  normalizeEdl,
  pasteAttributes,
  pasteClips,
  rippleDelete,
  setClipFades,
  setCredit,
  slipClip,
  splitClips,
  toSavedDocument,
  trimClipEnd,
  trimClipStart,
  updateClip,
  validateEdl,
} from './index.js';
import { assertValid, deepFreeze, testClip, testEdl } from './testkit.js';

const FOREST = {
  ...{ title: 'Foggy forest', creator: 'A. Person', provider: 'openverse', license: 'cc-by-4.0' },
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  url: 'https://www.flickr.com/photos/a/1',
};
const SOURCE = {
  ...{ provider: 'openverse', id: 'abc', title: 'Foggy forest', creator: 'A. Person' },
  ...{ pageUrl: FOREST.url, license: 'cc-by-4.0', licenseUrl: FOREST.licenseUrl },
  fetchedAt: '2026-11-28T12:00:00.000Z',
};
const still = (id, start, end, more = {}) =>
  testClip(id, start, end, { sourceFile: `/media/${id}.jpg`, ...more });
const doc = () =>
  deepFreeze(
    testEdl({
      v1: [still('p1', 0, 4, { credit: FOREST }), still('p2', 4, 8), testClip('f1', 8, 12)],
      a1: [testClip('m1', 0, 12, { sourceFile: '/media/m1.mp3' })],
    }),
  );
const clipOf = (edl, id) => edl.tracks.flatMap((track) => track.clips).find((c) => c.clipId === id);
const credited = (edl) =>
  edl.tracks
    .flatMap((track) => track.clips)
    .filter((clip) => clip.credit)
    .map((clip) => clip.clipId);

describe('clip.credit in the document', () => {
  it('is kept clean by loading, and saved as it is', () => {
    const raw = JSON.parse(JSON.stringify(doc()));
    raw.tracks[0].clips[1].credit = { title: '  By hand ', url: 'javascript:alert(1)', junk: true };
    raw.tracks[0].clips[2].credit = { provider: 'only' };
    const edl = normalizeEdl(raw);
    assertValid(edl);
    assert.deepEqual(clipOf(edl, 'p1').credit, FOREST);
    assert.deepEqual(clipOf(edl, 'p2').credit, { title: 'By hand' });
    assert.equal('credit' in clipOf(edl, 'f1'), false);
    const back = fromSavedDocument(JSON.parse(JSON.stringify(toSavedDocument(edl))));
    assert.deepEqual(clipOf(normalizeEdl(back.edl ?? back), 'p1').credit, FOREST);
    assert.deepEqual(normalizeEdl(edl), edl);
  });

  it('is checked by validateEdl', () => {
    const edl = JSON.parse(JSON.stringify(doc()));
    edl.tracks[0].clips[0].credit = { ...FOREST, url: 'ftp://files.example/a' };
    edl.tracks[0].clips[1].credit = null;
    const { valid, problems } = validateEdl(edl);
    assert.equal(valid, false);
    assert.deepEqual(
      problems.map((problem) => problem.path),
      ['tracks[0].clips[0].credit', 'tracks[0].clips[1].credit'],
    );
  });

  it('survives every edit of its clip', () => {
    const edl = doc();
    const edits = {
      split: splitClips(edl, 2),
      trimStart: trimClipStart(edl, 'p1', 1),
      trimEnd: trimClipEnd(edl, 'p1', 3),
      move: moveClips(edl, ['p1'], { delta: 20 }),
      slip: slipClip(edl, 'p1', 1),
      fades: setClipFades(edl, 'p1', { fadeIn: 0.5 }),
      patch: updateClip(edl, 'p1', { label: 'Opening', transform: { scale: 1.2 } }),
      rippleOther: rippleDelete(edl, ['p2']),
    };
    for (const [name, next] of Object.entries(edits)) {
      assert.notEqual(next, edl, `${name} changed the document`);
      assertValid(next);
      const kept = next.tracks.flatMap((track) => track.clips).filter((clip) => clip.credit);
      assert.ok(kept.length >= 1, `${name} kept the credit`);
      for (const clip of kept) assert.deepEqual(clip.credit, FOREST, name);
    }
    assert.equal(credited(edits.split).length, 2, 'both halves of a split carry it');
    assert.equal(credits(edits.split).length, 1, 'and still it is one source');
  });

  it('travels with a copy, and not with pasted attributes', () => {
    const edl = doc();
    const pasted = pasteClips(edl, copyClips(edl, ['p1']), { time: 20 });
    const [copyId] = newClipIds(edl, pasted);
    assert.deepEqual(clipOf(pasted, copyId).credit, FOREST);
    const twice = duplicateClips(edl, ['p1']);
    assert.equal(credited(twice).length, 2);
    assertValid(twice);
    const styled = pasteAttributes(updateClip(edl, 'p1', { volume: 0.5 }), 'p1', ['p2']);
    assert.equal('credit' in clipOf(styled, 'p2'), false);
  });

  it('cannot be written by updateClip, and does not pass to another file', () => {
    const edl = doc();
    assert.equal(updateClip(edl, 'p2', { credit: FOREST }), edl);
    assert.equal(updateClip(edl, 'p1', { credit: null }), edl);
    assert.deepEqual(
      clipOf(updateClip(edl, 'p1', { credit: { title: 'X' }, label: 'L' }), 'p1').credit,
      FOREST,
    );
    const replaced = updateClip(edl, 'p1', { sourceFile: '/media/other.jpg' });
    assert.equal(clipOf(replaced, 'p1').sourceFile, '/media/other.jpg');
    assert.equal('credit' in clipOf(replaced, 'p1'), false);
    assertValid(replaced);
  });
});

describe('setCredit', () => {
  it('writes, replaces and removes the credit of any number of clips in one step', () => {
    const edl = doc();
    const hand = { title: 'Birthday', creator: 'A friend', license: 'Used with permission' };
    const written = setCredit(edl, ['p2', 'm1'], { ...hand, junk: 1, url: 'not an address' });
    assertValid(written);
    assert.deepEqual(clipOf(written, 'p2').credit, hand);
    assert.deepEqual(clipOf(written, 'm1').credit, hand);
    assert.deepEqual(clipOf(written, 'p1').credit, FOREST);
    const replaced = setCredit(written, 'p1', { title: 'Renamed' });
    assert.deepEqual(clipOf(replaced, 'p1').credit, { title: 'Renamed' });
    const removed = setCredit(replaced, ['p1', 'p2', 'm1'], null);
    assert.deepEqual(credited(removed), []);
    assert.deepEqual(credited(setCredit(written, ['p2'], { provider: 'nothing said' })), [
      'p1',
      'm1',
    ]);
  });

  it('returns the same document when nothing changes', () => {
    const edl = doc();
    assert.equal(setCredit(edl, ['p1'], FOREST), edl);
    assert.equal(setCredit(edl, ['p1'], { ...FOREST }), edl);
    assert.equal(setCredit(edl, ['p2'], null), edl);
    assert.equal(setCredit(edl, [], FOREST), edl);
    assert.equal(setCredit(edl, ['nobody'], FOREST), edl);
    const locked = { ...edl, tracks: edl.tracks.map((track) => ({ ...track, locked: true })) };
    assert.equal(setCredit(locked, ['p1'], null), locked);
  });
});

describe('placing a file that has a source', () => {
  const item = (more = {}) => ({
    ...{
      filePath: '/project/stock/openverse-abc.jpg',
      filename: 'openverse-abc.jpg',
      type: 'image',
    },
    ...{ source: SOURCE, ...more },
  });

  it('gives the clip its credit', () => {
    const edl = doc();
    const placed = insertMedia(edl, item(), { time: 30 });
    const [id] = newClipIds(edl, placed);
    assert.deepEqual(clipOf(placed, id).credit, FOREST);
    assertValid(placed);
    const plain = insertMedia(edl, item({ source: null }), { time: 30 });
    assert.equal('credit' in clipOf(plain, newClipIds(edl, plain)[0]), false);
    const empty = insertMedia(edl, item({ source: { provider: 'x', id: '1' } }), { time: 30 });
    assert.equal('credit' in clipOf(empty, newClipIds(edl, empty)[0]), false);
  });

  it('gives it to the picture and the sound of a video', () => {
    const edl = doc();
    const video = item({
      filePath: '/project/gen/clip.mp4',
      type: 'video',
      duration: 3,
      hasAudio: true,
    });
    const placed = insertMedia(edl, video, { time: 30 });
    const ids = newClipIds(edl, placed);
    assert.equal(ids.length, 2);
    for (const id of ids) assert.deepEqual(clipOf(placed, id).credit, FOREST);
    assert.equal(credits(placed).filter((entry) => entry.url === FOREST.url)[0].clips.length, 3);
  });

  it('attachCredits gives clips the credit of their file, and never replaces one', () => {
    const edl = doc();
    const items = [
      { filePath: '/media/p2.jpg', source: { title: 'Second', creator: 'B', license: 'cc0-1.0' } },
      { filePath: '/media/p1.jpg', source: { title: 'Another title for the first' } },
      { filePath: '/media/f1.mp4', source: null },
      { filePath: '/media/m1.mp3' },
    ];
    const given = attachCredits(edl, items);
    assertValid(given);
    assert.deepEqual(clipOf(given, 'p2').credit, {
      title: 'Second',
      creator: 'B',
      license: 'cc0-1.0',
    });
    assert.deepEqual(clipOf(given, 'p1').credit, FOREST);
    assert.deepEqual(credited(given), ['p1', 'p2']);
    assert.equal(attachCredits(given, items), given);
    assert.equal(attachCredits(edl, []), edl);
    assert.equal(attachCredits(edl, null), edl);
    const locked = { ...edl, tracks: edl.tracks.map((track) => ({ ...track, locked: true })) };
    assert.deepEqual(credited(attachCredits(locked, items)), ['p1', 'p2']);
  });
});
