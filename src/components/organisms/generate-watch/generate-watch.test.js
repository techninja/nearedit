import { fixture, expect } from '@open-wc/testing';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { generateState } from '#utils/edl/index.js';
import { FOREST, carded, placed } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import { getDoc, loadDoc } from '#utils/editor/session.js';
import { resetConnected } from '#utils/generateUi/connected.js';
import { generateClips } from '#utils/generateUi/runtime.js';
import { resetGenerateJobs } from '#utils/generateUi/state.js';
import { NO_COMFY, madeFor, serverRoutes } from '#utils/generateUi/testkit.js';
import { clipBadges, onBadgesChange } from '#utils/timeline/badges.js';
import { exportState } from '#utils/ui/exportController.js';
import { mockApi, settle } from '#utils/ui/testing/mockApi.js';
import '#organisms/export-dialog/export-dialog.js';
import './generate-watch.js';

let id = '';
const clip = () => findClip(getDoc(), id).clip;
const badge = () => clipBadges(clip()).find((one) => one.id === 'generate');

describe('generate-watch', () => {
  let api;
  let job = { status: 'running', progress: 30, log: ['KSampler: 6 of 20'] };
  const serve = (has) => {
    api?.restore();
    resetConnected();
    api = mockApi({
      ...serverRoutes(has),
      'GET /api/render/presets': { data: [{ id: 'standard', label: 'Standard', description: '' }] },
      'POST /api/render/plan': { width: 1920, height: 1080, fps: 30, duration: 12, warnings: [] },
      'POST /api/generate': [202, { jobId: 'j1' }],
      'GET /api/jobs/j1': () => ({ id: 'j1', type: 'generate', ...job }),
      'GET /api/jobs/j1/result': () => madeFor(FOREST, { clipId: id }),
      'DELETE /api/jobs/j1': [204, null],
    });
  };
  beforeEach(async () => {
    resetGenerateJobs();
    job = { status: 'running', progress: 30, log: ['KSampler: 6 of 20'] };
    exportState.set({ adaptationId: '', presets: [], job: null, result: null, starting: false });
    await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1', adaptationName: 'Main' });
    serve({ comfy: true });
  });
  afterEach(() => api.restore());

  it('draws the stand-in card of a clip that has none, and generates nothing by itself', async () => {
    const bare = placed();
    id = bare.id;
    loadDoc(bare.edl);
    expect(clip().placeholder).to.equal(true);
    await fixture(`<generate-watch></generate-watch>`);
    await settle(600);
    expect([clip().placeholder, generateState(clip())]).to.deep.equal([false, 'standin']);
    expect(api.calls.filter((call) => call.path === '/api/generate/standin').length).to.equal(1);
    expect(api.calls.some((call) => call.path === '/api/generate')).to.equal(false);
  });

  it('badges timeline clips: a stand-in, a generation with its progress, nothing when ready', async () => {
    const start = carded();
    id = start.id;
    loadDoc(start.edl);
    const el = await fixture(`<generate-watch></generate-watch>`);
    await settle(100);
    expect([badge().text, badge().tone]).to.deep.equal(['Stand-in', 'warn']);
    let redrawn = 0;
    const stopListening = onBadgesChange(() => (redrawn += 1));
    generateClips([id]);
    await settle(200);
    expect([badge().text, badge().tone]).to.deep.equal(['Gen 30%', 'busy']);
    expect(redrawn).to.be.greaterThan(0, 'the timeline is told to draw again');
    expect(el.querySelector('[role="status"]').textContent).to.equal('Generating 1 clip');
    job = { status: 'complete', progress: 100, log: [] };
    await settle(3400); // the job is followed by polling here: there is no socket
    expect([generateState(clip()), badge()]).to.deep.equal(['ready', undefined]);
    expect(el.querySelector('[role="status"]').textContent).to.equal('');
    stopListening();
    el.remove();
    const standIn = findClip(start.edl, id).clip;
    expect(clipBadges(standIn).some((one) => one.id === 'generate')).to.equal(
      false,
      'the badge goes with the watcher',
    );
  }).timeout(8000);

  it('the export dialog names the clips that would render as stand-ins and generates them first', async () => {
    const start = carded();
    id = start.id;
    loadDoc(start.edl);
    job = { status: 'complete', progress: 100, log: [] };
    await fixture(`<generate-watch></generate-watch>`);
    const el = await fixture(`<export-dialog></export-dialog>`);
    el.open = true;
    await settle(250);
    const note = el.querySelector('.export-dialog-generate');
    expect(note.querySelector('strong').textContent).to.equal(
      '1 generated clip is still a stand-in: “a foggy pine forest at dawn, wide shot”.',
    );
    expect(note.textContent).to.contain('A render generates nothing');
    const first = note.querySelector('.export-dialog-generate-first');
    expect(first.textContent.trim()).to.equal('Generate it first');
    first.click();
    await settle(600);
    expect(generateState(clip())).to.equal('ready');
    expect(el.querySelector('.export-dialog-generate')).to.equal(null);
  });

  it('the export dialog says why nothing can generate them, in the server’s words', async () => {
    const start = carded();
    id = start.id;
    loadDoc(start.edl);
    serve({ comfy: false });
    await fixture(`<generate-watch></generate-watch>`);
    const el = await fixture(`<export-dialog></export-dialog>`);
    el.open = true;
    await settle(250);
    const note = el.querySelector('.export-dialog-generate');
    expect(note.querySelector('.error-message').textContent).to.equal(
      `Nothing connected can make them: ${NO_COMFY}`,
    );
    expect(note.querySelector('.export-dialog-generate-first').textContent.trim()).to.equal(
      'Check again',
    );
  });
});
