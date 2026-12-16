import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import ViewState from '#store/ViewState.js';
import { clipOf, testClip, testEdl } from '#utils/edl/testkit.js';
import * as session from '#utils/editor/session.js';
import { getSelection, getView } from '#utils/editor/view.js';
import { clearLibrary, getMediaItem } from '#utils/media/library.js';
import { finderState, resetFinder } from './finder.js';
import { pickFailure, pickItem, placeOnTimeline } from './pick.js';
import { fakeFetch, fetched, foundItem } from './testkit.js';

// The transport parks its clock with the window's timers when the cursor is moved.
globalThis.window ||= /** @type {any} */ ({ setTimeout: () => 0, clearTimeout() {} });
let server;
const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));
const stills = () =>
  session
    .getDoc()
    .tracks.flatMap((track) => track.clips.map((clip) => ({ ...clip, track: track.trackId })))
    .filter((clip) => clip.sourceFile.includes('/stock/'))
    .sort((a, b) => a.timelineStart - b.timelineStart);
const pickOf = (item) => finderState.get().picks[`${item.provider}:${item.id}`];

/** A server that copies any picture asked for, and lists what it copied. */
function copying(extra = {}) {
  const copied = [];
  return fakeFetch({
    'POST /api/stock/fetch': ({ body }) => {
      const answer = fetched(foundItem(body.id));
      copied.push(answer.media);
      return answer;
    },
    'GET /api/media': () => ({ data: copied, total: copied.length }),
    ...extra,
  });
}

beforeEach(async () => {
  session.loadDoc(testEdl({ v1: [testClip('talk', 0, 60)] }));
  await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1', loaded: true });
  await store.set(ViewState, { selection: [], cursorPosition: 10, autoCrossfade: true });
});
afterEach(() => {
  server?.restore();
  server = null;
  resetFinder();
  clearLibrary();
});

describe('picking a found picture', () => {
  it('copies it into the project and puts it at the cursor, above the footage', async () => {
    server = copying();
    const item = foundItem('abc');
    const picking = pickItem(item);
    assert.equal(pickOf(item).status, 'fetching');
    assert.equal(await picking, true);
    const [call] = server.calls;
    assert.deepEqual(call.body, { projectId: 'p1', provider: 'openverse', id: 'abc' });
    const [still] = stills();
    assert.deepEqual([still.timelineStart, still.timelineEnd], [10, 15]);
    assert.notEqual(still.track, 'v1', 'on a track above the footage');
    assert.equal(still.credit.title, 'Picture abc');
    assert.equal(still.transform.kenBurns.enabled, true);
    assert.equal(clipOf(session.getDoc(), 'talk').timelineEnd, 60);
    await tick();
    assert.deepEqual(getSelection(), [still.clipId]);
    assert.equal(getView().cursorPosition, 15, 'the next one follows');
    assert.equal(getView().activeTrackId, still.track);
    assert.deepEqual(
      [pickOf(item).status, pickOf(item).message],
      ['done', 'On Video 2 at 00:00:10:00.'],
    );
    assert.equal(getMediaItem(still.sourceFile).source.id, 'abc', 'the bin was reloaded');
    assert.equal(session.undo(), true);
    assert.deepEqual(stills(), [], 'one undo step');
    assert.equal(session.undo(), false);
  });

  it('puts pictures picked in a row one after the other, each with another move', async () => {
    server = copying();
    const done = await Promise.all(['a', 'b', 'c'].map((id) => pickItem(foundItem(id))));
    assert.deepEqual(done, [true, true, true]);
    const placed = stills();
    assert.deepEqual(
      placed.map((clip) => [clip.timelineStart, clip.timelineEnd]),
      [
        [10, 15],
        [15, 20],
        [20, 25],
      ],
    );
    assert.equal(new Set(placed.map((clip) => clip.track)).size, 1, 'on one track');
    const moves = placed.map((clip) => JSON.stringify(clip.transform.kenBurns));
    assert.equal(new Set(moves).size, 3, 'three different moves');
  });

  it('goes where it was dropped', async () => {
    server = copying();
    await tick();
    const cursor = getView().cursorPosition;
    assert.equal(await pickItem(foundItem('d'), { time: 30, trackId: 'v1' }), true);
    const [still] = stills();
    assert.deepEqual([still.timelineStart, still.track], [30, 'v1']);
    await tick();
    assert.equal(getView().cursorPosition, cursor, 'a drop leaves the cursor where it was');
  });

  it('takes “slow down” as a message with a time, and says why a fetch failed', async () => {
    const limited = { error: 'Openverse is limiting requests. Try again in 8 s.', retryAfter: 8 };
    server = fakeFetch({ 'POST /api/stock/fetch': [429, limited] });
    const item = foundItem('x');
    const before = Date.now();
    assert.equal(await pickItem(item), false);
    assert.equal(pickOf(item).status, 'limited');
    assert.ok(pickOf(item).retryAt >= before + 8000);
    assert.deepEqual(stills(), []);
    assert.equal(session.canUndo(), false);
    server.restore();
    const refused = {
      error: 'This picture is not fetched: its licence does not allow changing it.',
    };
    server = fakeFetch({
      'POST /api/stock/fetch': [422, { ...refused, detail: 'https://x.org/1' }],
    });
    assert.equal(await pickItem(item), false);
    assert.deepEqual(pickOf(item), {
      status: 'failed',
      message: `${refused.error} — https://x.org/1`,
    });
    assert.equal(
      pickFailure({ status: 502, message: '' }).message,
      'The picture could not be copied',
    );
  });

  it('does not fetch the same picture twice at once, and passes on warnings', async () => {
    const answer = { ...fetched(foundItem('w')), warnings: ['Unsplash could not be told'] };
    server = fakeFetch({ 'POST /api/stock/fetch': answer, 'GET /api/media': { data: [] } });
    const item = foundItem('w');
    const [first, second] = await Promise.all([pickItem(item), pickItem(item)]);
    assert.deepEqual([first, second], [true, false]);
    assert.equal(server.calls.filter((call) => call.method === 'POST').length, 1);
    assert.match(
      pickOf(item).message,
      /^On Video 2 at 00:00:10:00\. Unsplash could not be told\.$/,
    );
  });

  it('places a file of the bin the same way, and refuses what is not a picture', () => {
    const { media } = fetched(foundItem('m'));
    assert.match(placeOnTimeline(media, { time: 3 }), /^On Video 2 at 00:00:03:00$/);
    assert.equal(placeOnTimeline({ filePath: '/a.mp3', type: 'audio' }), '');
  });
});
