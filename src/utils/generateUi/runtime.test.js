import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { generateState, updateGenerate } from '#utils/edl/index.js';
import { FOREST, carded } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import * as session from '#utils/editor/session.js';
import { generateJobLabel } from '#utils/generate/index.js';
import { jobState, refreshJobs } from '#utils/ui/jobCenter.js';
import { clearToasts, toastState } from '#utils/ui/toast.js';
import { fakeBrowser, fakeFetch } from '#utils/webUi/testkit.js';
import { resetConnected } from './connected.js';
import { followed } from './request.js';
import { cancelGenerate, generateClips, generateWaiting, startGenerating } from './runtime.js';
import { generateUi } from './state.js';
import { NO_COMFY, madeFor, serverRoutes } from './testkit.js';

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
let net = { calls: /** @type {any[]} */ ([]), restore: () => {} };
let leave = () => {};
let stop = () => {};
let id = '';

/** Wait until something is true. @param {() => boolean} test */
async function until(test, what = 'the condition') {
  for (let waited = 0; !test(); waited += 5) {
    if (waited > 4000) throw new Error(`Timed out waiting for ${what}`);
    await tick(5);
  }
}
const clip = () => findClip(session.getDoc(), id).clip;
const stateOf = () => generateState(clip());
const note = () => generateUi.get().byClip[id];
const posts = () => net.calls.filter((call) => call.path === '/api/generate');
const made = (over = {}) => madeFor(FOREST, { clipId: id, ...over });

/**
 * A server with a ComfyUI on which `POST /generate` starts job `j1`.
 * @param {() => Record<string, any>} job - Its state, asked for on every poll
 * @param {Record<string, any>} [more]
 */
function server(job, more = {}) {
  return fakeFetch({
    ...serverRoutes({ comfy: true }),
    'POST /api/generate': [
      202,
      { jobId: 'j1', key: made().key, preset: 'still', backend: 'comfyui' },
    ],
    'GET /api/jobs/j1': () => ({ id: 'j1', type: 'generate', progress: 0, log: [], ...job() }),
    'GET /api/jobs/j1/result': () => made(),
    'DELETE /api/jobs/j1': [204, null],
    ...more,
  });
}

before(() => (leave = fakeBrowser()));
after(() => leave());
beforeEach(async () => {
  const fixture = carded();
  id = fixture.id;
  session.loadDoc(fixture.edl);
  clearToasts();
  resetConnected();
  followed.clear();
  jobState.set({ jobs: [] });
  await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1' });
});
afterEach(() => {
  stop();
  net.restore();
});

describe('generated clips in the running editor', () => {
  it('generates nothing by itself; asked, it follows the job and attaches without an undo step', async () => {
    let state = { status: 'running', progress: 40, log: ['Connecting', 'KSampler: 8 of 20'] };
    net = server(() => state);
    stop = startGenerating({ delay: 5 });
    await tick(60);
    assert.equal(posts().length, 0, 'opening the editor generates nothing');
    assert.equal(generateClips([id]), 1);
    await until(() => note()?.status === 'running', 'progress');
    assert.deepEqual(
      [note().progress, note().message, note().jobId],
      [40, 'KSampler: 8 of 20', 'j1'],
    );
    const { projectId, generate, width, height, clipId } = posts()[0].body;
    assert.deepEqual(
      [projectId, generate.prompt, width, height, clipId],
      ['p1', FOREST.prompt, 1280, 720, id],
    );
    state = { status: 'complete', progress: 100, log: [] };
    await until(() => stateOf() === 'ready', 'the take');
    await until(() => !note());
    assert.equal(toastState.get().toasts.at(-1).title, 'Picture ready');
    assert.equal(session.canUndo(), false, 'the finished job was no step of its own');
    assert.equal(posts().length, 1);
  });

  it('says what the server lacks when nothing is connected, and asks for nothing', async () => {
    net = fakeFetch(serverRoutes({ comfy: false }));
    stop = startGenerating({ delay: 5 });
    generateClips([id]);
    await until(() => note()?.status === 'unavailable', 'the answer');
    assert.equal(note().message, NO_COMFY);
    assert.equal(posts().length, 0);
    assert.equal(stateOf(), 'standin');
    const { connected } = generateUi.get();
    assert.deepEqual([connected.known, connected.defaults.image], [true, '']);
    assert.equal(connected.speech.available, false);
  });

  it('keeps a failure in the server’s words, says so, and generates when asked again', async () => {
    let failing = true;
    net = server(() =>
      failing
        ? { status: 'error', error: '“Checkpoint” (node 4): the model file is not installed' }
        : { status: 'complete' },
    );
    stop = startGenerating({ delay: 5 });
    generateClips([id]);
    await until(() => note()?.status === 'error', 'the failure');
    assert.match(note().message, /Checkpoint/);
    const toast = toastState.get().toasts.at(-1);
    assert.deepEqual(
      [toast.kind, toast.title],
      ['error', 'No picture of “a foggy pine forest at dawn, wide shot”'],
    );
    failing = false;
    await generateWaiting();
    assert.equal(stateOf(), 'ready', 'generateWaiting resolves when the last one has ended');
  });

  it('cancels the job on the server and leaves a state that can be asked again', async () => {
    let status = 'running';
    net = server(() => ({ status, progress: 25, log: ['KSampler: 5 of 20'] }));
    stop = startGenerating({ delay: 5 });
    generateClips([id]);
    await until(() => note()?.status === 'running');
    cancelGenerate(id);
    await until(() => note()?.status === 'cancelled', 'the cancellation');
    assert.ok(net.calls.some((call) => call.method === 'DELETE' && call.path === '/api/jobs/j1'));
    assert.equal(stateOf(), 'standin');
    status = 'complete';
    generateClips([id]);
    await until(() => stateOf() === 'ready');
    assert.equal(posts().length, 2);
  });

  it('a refusal before a job exists comes back as its reason, and what is connected is asked again', async () => {
    const refusal = { error: 'Nothing is connected that can make a picture. ComfyUI went away' };
    net = server(() => ({ status: 'complete' }), { 'POST /api/generate': [503, refusal] });
    stop = startGenerating({ delay: 5 });
    generateClips([id]);
    await until(() => note()?.status === 'error');
    assert.equal(note().message, refusal.error);
    await until(
      () => net.calls.some((call) => call.path === '/api/generate/status?fresh'),
      'a fresh look',
    );
  });

  it('after a reload it finds the job of a clip by its label and starts no second one', async () => {
    let status = 'running';
    const theirs = { id: 'j7', type: 'generate', projectId: 'p1', label: generateJobLabel(FOREST) };
    net = fakeFetch({
      ...serverRoutes({ comfy: true }),
      'GET /api/jobs': () => ({
        data: [{ ...theirs, status, progress: 55, log: [], updatedAt: 1 }],
      }),
      'GET /api/jobs/j7': () => ({ ...theirs, status, progress: 55, log: ['KSampler: 11 of 20'] }),
      'GET /api/jobs/j7/result': () => made(),
    });
    stop = startGenerating({ delay: 5 });
    await until(() => note()?.status === 'running', 'the job to be found');
    assert.equal(note().progress, 55);
    status = 'complete';
    await until(() => stateOf() === 'ready', 'its take');
    assert.equal(posts().length, 0, 'nothing was asked a second time');
  });

  it('attaches what finished while no page was open, and what another tab finished', async () => {
    const { cached: _cached, ...result } = made({ clipId: '' });
    const done = { id: 'j8', type: 'generate', projectId: 'p1', label: generateJobLabel(FOREST) };
    net = fakeFetch({
      ...serverRoutes({ comfy: true }),
      'GET /api/jobs': { data: [{ ...done, status: 'complete', updatedAt: 2, result }] },
    });
    stop = startGenerating({ delay: 5 });
    await until(() => stateOf() === 'ready', 'the finished take');
    assert.equal(posts().length, 0);
    // Another tab: a job that was running ends.
    session.edit((doc) => updateGenerate(doc, id, { seed: 5 }));
    const other = madeFor({ ...FOREST, seed: 5 });
    const job = { id: 'j9', type: 'generate', projectId: 'p1', label: 'x', updatedAt: 3 };
    let ended = false;
    net.restore();
    net = fakeFetch({
      ...serverRoutes({ comfy: true }),
      'GET /api/jobs': () => ({
        data: [
          ended
            ? { ...job, status: 'complete', updatedAt: 4, result: other }
            : { ...job, status: 'running' },
        ],
      }),
    });
    await refreshJobs();
    ended = true;
    await refreshJobs();
    await until(() => stateOf() === 'ready' && clip().generate.takes.length === 2, 'their take');
  });
});
