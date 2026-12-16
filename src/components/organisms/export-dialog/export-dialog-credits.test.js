import { fixture, expect, waitUntil } from '@open-wc/testing';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { kitState, standIn } from '#utils/brandUi/kitState.js';
import { creditCards, setCredit } from '#utils/edl/index.js';
import { testClip, testEdl } from '#utils/edl/testkit.js';
import { edit, getDoc, loadDoc } from '#utils/editor/session.js';
import { placeCreditsCard } from '#utils/stockUi/creditsCard.js';
import { exportState } from '#utils/ui/exportController.js';
import { mockApi, settle } from '#utils/ui/testing/mockApi.js';
import { toastState } from '#utils/ui/toast.js';
import './export-dialog.js';

const DONE = {
  ...{ output: '/renders/Main.mp4', file: 'Main.mp4', url: '/api/render/file/Main.mp4' },
  ...{ duration: 10, size: 1000, width: 1920, height: 1080, fps: 30, warnings: [] },
};
const BY = { title: 'Foggy forest', creator: 'A. Person', license: 'cc-by-4.0' };
const doc = (credit) =>
  testEdl({ v1: [testClip('a', 0, 5, credit ? { credit } : {}), testClip('b', 5, 10)] });

describe('export-dialog and credits', () => {
  let api;
  let result;
  async function open(edl) {
    loadDoc(edl);
    const el = await fixture(`<export-dialog></export-dialog>`);
    el.open = true;
    await settle(200);
    return el;
  }
  const file = (el) => el.querySelector('input[name="creditsFile"]');
  const posted = () => api.calls.find((c) => c.method === 'POST' && c.path === '/api/render');

  beforeEach(async () => {
    localStorage.removeItem('nearedit_stock');
    kitState.set(standIn('p1', 'fallback'));
    result = { ...DONE };
    exportState.set({ adaptationId: '', presets: [], job: null, result: null, starting: false });
    await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1', adaptationName: 'Main' });
    await store.set(ProjectState, { dirty: false, saveError: '' });
    api = mockApi({
      'GET /api/render/presets': { data: [{ id: 'standard', label: 'Standard', description: '' }] },
      'POST /api/render/plan': { width: 1920, height: 1080, fps: 30, duration: 10, warnings: [] },
      'POST /api/render': [202, { jobId: 'r1' }],
      'GET /api/jobs/r1': { id: 'r1', type: 'render', status: 'complete', progress: 100 },
      'GET /api/jobs/r1/result': () => result,
    });
  });
  afterEach(() => api.restore());

  it('switches the credits file on by itself when the timeline owes any, and offers the file', async () => {
    const el = await open(doc(BY));
    expect(exportState.get().credits).to.equal('txt');
    expect(file(el).checked).to.equal(true);
    expect(el.querySelector('.stock-credits-statement').textContent).to.contain(
      '1 source must be credited: Foggy forest',
    );
    expect(el.querySelector('.export-dialog-credits')).to.equal(null, 'nothing goes missing');
    Object.assign(result, {
      credits: 'Main.credits.txt',
      creditsUrl: '/api/render/file/Main.credits.txt',
    });
    el.querySelector('.export-dialog-start').click();
    await waitUntil(() => el.querySelector('.export-dialog-done'), 'the render finishes');
    expect(posted().body.credits).to.equal('txt');
    const saved = el.querySelector('.export-dialog-credits-file');
    expect(saved.querySelector('.export-dialog-file').textContent).to.equal('Main.credits.txt');
    const link = saved.querySelector('a');
    expect(link.getAttribute('href')).to.equal('/api/render/file/Main.credits.txt?download');
    expect(link.hasAttribute('download')).to.equal(true);
    // "Copy" reads the file and puts its text on the clipboard, for a description box.
    const mocked = globalThis.fetch;
    const text = 'Credits\n\n“Foggy forest” by A. Person — CC BY 4.0\n';
    globalThis.fetch = async (input, init) =>
      String(input).endsWith('Main.credits.txt') ? new Response(text) : mocked(input, init);
    let copied = '';
    const writeText = async (value) => void (copied = value);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    saved.querySelector('.export-dialog-copy').click();
    await waitUntil(() => copied, 'nothing was copied');
    globalThis.fetch = mocked;
    expect(copied).to.equal(text);
    await waitUntil(() =>
      toastState.get().toasts.some((toast) => toast.title === 'Credits copied'),
    );
  });

  it('asks for no file when nothing is owed', async () => {
    const el = await open(doc(null));
    expect(exportState.get().credits).to.equal('');
    expect(file(el).disabled).to.equal(true);
    el.querySelector('.export-dialog-start').click();
    await waitUntil(() => el.querySelector('.export-dialog-done'), 'the render finishes');
    expect('credits' in posted().body).to.equal(false);
    expect(el.querySelector('.export-dialog-credits-file')).to.equal(null);
  });

  it('says so when a credit that is a must would go missing — and never refuses the export', async () => {
    const el = await open(doc(BY));
    file(el).checked = false;
    file(el).dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(exportState.get().credits).to.equal('');
    const note = el.querySelector('.export-dialog-credits');
    expect(note.dataset.kind).to.equal('missing');
    expect(note.textContent).to.contain(
      '1 source has to be credited, and this export gives no credit',
    );
    expect(el.querySelector('.export-dialog-start').disabled).to.equal(false);
    note.querySelector('button').click();
    await settle();
    expect(exportState.get().credits).to.equal('txt');
    expect(el.querySelector('.export-dialog-credits')).to.equal(null);
    // Opened again, the file is on again by itself.
    file(el).checked = false;
    file(el).dispatchEvent(new Event('change', { bubbles: true }));
    el.open = false;
    await settle();
    el.open = true;
    await settle(200);
    expect(exportState.get().credits).to.equal('txt');
  });

  it('offers to bring a credits card that fell behind up to date', async () => {
    loadDoc(doc(BY));
    placeCreditsCard();
    edit((edl) => setCredit(edl, ['b'], { title: 'Harbour', license: 'cc-by-sa-4.0' }));
    const el = await open(getDoc());
    const note = el.querySelector('.export-dialog-credits');
    expect(note.dataset.kind).to.equal('stale');
    const plans = () => api.calls.filter((c) => c.path === '/api/render/plan').length;
    const before = plans();
    note.querySelector('button').click();
    await settle();
    expect(creditCards(getDoc())[0].clip.element.slots.c2).to.contain('Harbour');
    expect(el.querySelector('.export-dialog-credits')).to.equal(null);
    expect(plans()).to.equal(before + 1, 'the timeline changed: the plan is asked again');
  });
});
