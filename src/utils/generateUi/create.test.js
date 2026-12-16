import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import ViewState from '#store/ViewState.js';
import { captionInfo, generateState, isSpeechClip } from '#utils/edl/index.js';
import { empty } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import * as session from '#utils/editor/session.js';
import { getSelection } from '#utils/editor/view.js';
import { fakeBrowser, fakeFetch } from '#utils/webUi/testkit.js';
import { checkConnected, resetConnected } from './connected.js';
import { addGenerated } from './createActions.js';
import { createView } from './createView.js';
import { addNarration, scriptFacts } from './narrate.js';
import { startGenerating } from './runtime.js';
import { generateUi } from './state.js';
import { NO_COMFY, NO_NARRATION, madeFor, serverRoutes } from './testkit.js';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const SCRIPT =
  'Every edit starts with a cut.\n\nThe second paragraph says more,\nover two lines.\n\nAnd a third.';
let net = { calls: /** @type {any[]} */ ([]), restore: () => {} };
let leave = () => {};
let stop = () => {};

/** Wait until something is true. @param {() => boolean} test */
async function until(test, what = 'the condition') {
  for (let waited = 0; !test(); waited += 5) {
    if (waited > 4000) throw new Error(`Timed out waiting for ${what}`);
    await tick(5);
  }
}
const clip = (/** @type {string} */ id) => findClip(session.getDoc(), id).clip;
const posts = (/** @type {string} */ path) => net.calls.filter((call) => call.path === path);

before(() => (leave = fakeBrowser()));
after(() => leave());
beforeEach(async () => {
  session.loadDoc(empty());
  resetConnected();
  await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1' });
  await store.set(ViewState, { cursorPosition: 5, selection: [], ripple: false });
});
afterEach(() => {
  stop();
  net.restore();
});

describe('Create ▸ Generate', () => {
  it('with nothing connected a picture lands as a stand-in, selected, in one undo step', async () => {
    net = fakeFetch(serverRoutes({ comfy: false }));
    stop = startGenerating({ delay: 5 });
    const added = await addGenerated({ kind: 'image', prompt: '  a red fox in snow ' });
    const [id] = added.clipIds;
    assert.equal(added.generating, false);
    assert.equal(
      added.message,
      'Added a picture on V1 at 00:00:05:00 — a stand-in until a generator is connected',
    );
    assert.deepEqual([clip(id).timelineStart, clip(id).timelineEnd], [5, 10]);
    assert.equal(clip(id).generate.prompt, 'a red fox in snow');
    assert.deepEqual([generateState(clip(id)), clip(id).placeholder], ['standin', false]);
    assert.equal(
      clip(id).generate.takes[0].standIn,
      true,
      'the card was there from the first moment',
    );
    assert.deepEqual(getSelection(), [id]);
    await tick(40);
    assert.equal(posts('/api/generate').length, 0);
    assert.equal(posts('/api/generate/standin').length, 1, 'the card is not asked for twice');
    session.undo();
    assert.equal(session.getDoc().tracks.flatMap((track) => track.clips).length, 2);
    assert.equal(session.canUndo(), false);
  });

  it('with a generator a clip is added and generated straight away', async () => {
    const job = { id: 'j1', type: 'generate', status: 'complete', progress: 100, log: [] };
    /** @type {any} */
    let asked = null;
    net = fakeFetch({
      ...serverRoutes({ comfy: true }),
      'POST /api/generate': (/** @type {any} */ body) => {
        asked = body;
        return [202, { jobId: 'j1' }];
      },
      'GET /api/jobs/j1': job,
      'GET /api/jobs/j1/result': () =>
        madeFor(asked.generate, {
          clipId: asked.clipId,
          duration: 2.0625,
          width: 832,
          height: 480,
        }),
    });
    stop = startGenerating({ delay: 5 });
    const added = await addGenerated({ kind: 'video', prompt: 'waves on a beach', seconds: 3 });
    const [id] = added.clipIds;
    assert.equal(added.generating, true);
    assert.match(added.message, /^Added a clip on V1 at 00:00:05:00 — generating it now$/);
    await until(() => generateState(clip(id)) === 'ready', 'the take');
    assert.deepEqual([asked.generate.kind, asked.seconds, asked.clipId], ['video', 3, id]);
    assert.ok(clip(id).timelineEnd - clip(id).timelineStart < 2.1, 'cut to what was made');
    assert.equal(session.canUndo(), true);
    session.undo();
    assert.equal(session.canUndo(), false, 'adding it was the one step');
  });

  it('says what the section would do', async () => {
    net = fakeFetch(serverRoutes({ comfy: false, speech: 'missing' }));
    const off = await checkConnected();
    const form = { kind: 'image', script: '', seconds: 5, preset: '' };
    const picture = createView(form, off);
    assert.deepEqual([picture.can, picture.action], [false, 'Add picture as a stand-in']);
    assert.deepEqual(
      [picture.cannot.title, picture.cannot.reason],
      ['Nothing connected can make a picture yet', NO_COMFY],
    );
    assert.equal(createView({ ...form, kind: 'speech' }, off).cannot.reason, NO_NARRATION);
    net.restore();
    net = fakeFetch(serverRoutes({ comfy: true, speech: true }));
    const on = await checkConnected(true);
    assert.equal(net.calls[0].path, '/api/generate/status?fresh');
    assert.deepEqual(
      [createView(form, on).action, createView(form, on).cannot],
      ['Generate picture', null],
    );
    const video = createView({ ...form, kind: 'video', seconds: 8 }, on);
    assert.equal(video.lengthNote, '“Wan t2v” makes at most 3 s: the clip will be that long.');
    assert.deepEqual(
      video.presets.map((preset) => preset.id),
      ['t2v', 'i2v'],
    );
    assert.match(
      createView({ ...form, kind: 'speech', script: SCRIPT }, on).scriptNote,
      /^3 paragraphs → 3 clips, one after another, about 0:\d\d$/,
    );
    assert.deepEqual(scriptFacts('').paragraphs, 0);
  });
});

describe('narrate a script', () => {
  it('makes one clip a paragraph, end to end, captions on, in one undo step', async () => {
    net = fakeFetch(serverRoutes({ comfy: false, speech: false }));
    stop = startGenerating({ delay: 5 });
    const added = await addNarration({ text: SCRIPT, voice: 'af_heart' });
    assert.equal(added.clipIds.length, 3);
    assert.match(
      added.message,
      /^Added 3 narration clips on .+ at 00:00:05:00, captions on — stand-ins until a generator is connected$/,
    );
    const clips = added.clipIds.map(clip);
    assert.deepEqual(
      clips.map((one) => one.generate.text),
      [
        'Every edit starts with a cut.',
        'The second paragraph says more, over two lines.',
        'And a third.',
      ],
    );
    assert.ok(clips.every((one) => isSpeechClip(one) && one.generate.voice === 'af_heart'));
    assert.ok(
      clips.every((one) => generateState(one) === 'standin' && !one.placeholder),
      'stand-ins at once',
    );
    assert.equal(clips[0].timelineStart, 5);
    assert.ok(Math.abs(clips[1].timelineStart - clips[0].timelineEnd) < 0.05, 'end to end');
    assert.ok(Math.abs(clips[2].timelineStart - clips[1].timelineEnd) < 0.05);
    assert.ok(
      added.clipIds.every((id) => captionInfo(session.getDoc(), id).on),
      'captions on',
    );
    assert.deepEqual(getSelection(), added.clipIds);
    await tick(40);
    assert.equal(posts('/api/generate/standin').length, 3);
    session.undo();
    assert.equal(
      session.getDoc().tracks.flatMap((track) => track.clips).length,
      2,
      'one undo takes all of it',
    );
    assert.equal(session.canUndo(), false);
  });

  it('generates each paragraph when an engine is there; a new take gives its clip its length', async () => {
    /** @type {Record<string, any>} */
    const asked = {};
    let serial = 0;
    net = fakeFetch({
      ...serverRoutes({ comfy: false, speech: true }),
      'POST /api/generate': (/** @type {any} */ body) => {
        const jobId = `s${++serial}`;
        asked[jobId] = body;
        return [202, { jobId }];
      },
      ...Object.fromEntries(
        [1, 2, 3].flatMap((n) => [
          [`GET /api/jobs/s${n}`, { id: `s${n}`, type: 'generate', status: 'complete', log: [] }],
          [
            `GET /api/jobs/s${n}/result`,
            () =>
              madeFor(asked[`s${n}`].generate, {
                clipId: asked[`s${n}`].clipId,
                duration: 4,
                backend: 'kokoro',
                width: 0,
                height: 0,
              }),
          ],
        ]),
      ),
    });
    stop = startGenerating({ delay: 5 });
    const added = await addNarration({ text: SCRIPT, voice: 'af_heart', captions: false });
    assert.equal(added.generating, true);
    assert.match(added.message, /generating them now$/);
    assert.equal(captionInfo(session.getDoc(), added.clipIds[0]).on, false);
    await until(
      () => added.clipIds.every((id) => generateState(clip(id)) === 'ready'),
      'three takes',
    );
    const clips = added.clipIds.map(clip);
    assert.deepEqual(
      clips.map((one) => Math.round((one.timelineEnd - one.timelineStart) * 10) / 10),
      [4, 4, 4],
    );
    assert.deepEqual(
      clips.map((one) => Math.round(one.timelineStart)),
      [5, 9, 13],
      'the paragraphs stay end to end',
    );
    assert.equal(Object.keys(generateUi.get().byClip).length, 0);
    assert.equal(posts('/api/generate').length, 3);
  });

  it('adds nothing for a script that says nothing', async () => {
    net = fakeFetch(serverRoutes({}));
    const added = await addNarration({ text: ' \n\n ' });
    assert.deepEqual([added.clipIds, added.message], [[], 'Type what should be said first']);
    assert.equal(net.calls.length, 0);
  });
});
