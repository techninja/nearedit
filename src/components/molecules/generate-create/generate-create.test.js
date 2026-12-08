import { fixture, expect, oneEvent } from '@open-wc/testing';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import ViewState from '#store/ViewState.js';
import { captionInfo, generateState } from '#utils/edl/index.js';
import { empty } from '#utils/edl/generatedFixture.js';
import { canUndo, getDoc, loadDoc, undo } from '#utils/editor/session.js';
import { resetConnected } from '#utils/generateUi/connected.js';
import { createIntent } from '#utils/generateUi/intent.js';
import { startGenerating } from '#utils/generateUi/runtime.js';
import { NO_COMFY, madeFor, serverRoutes } from '#utils/generateUi/testkit.js';
import { mockApi, settle } from '#utils/ui/testing/mockApi.js';
import './generate-create.js';

const generated = () =>
  getDoc()
    .tracks.flatMap((track) => track.clips)
    .filter((clip) => clip.generate);
const SCRIPT = 'Every edit starts with a cut.\n\nThen a second paragraph.\n\nAnd a third.';

async function mount() {
  const el = await fixture(`<generate-create></generate-create>`);
  await settle();
  const type = (text) => {
    const box = el.querySelector('textarea');
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    return box;
  };
  const kind = async (id) => {
    el.querySelector(`[data-kind="${id}"]`).click();
    await settle();
  };
  const add = () => el.querySelector('.generate-create-add');
  return { el, type, kind, add };
}

describe('generate-create', () => {
  let api;
  let stop = () => {};
  const serve = (has, more = {}) => {
    api?.restore();
    resetConnected();
    api = mockApi({ ...serverRoutes(has), ...more });
  };
  beforeEach(async () => {
    loadDoc(empty());
    createIntent.set({ kind: '', serial: 0 });
    await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1' });
    await store.set(ViewState, { cursorPosition: 5, selection: [], ripple: false });
    serve({ comfy: false, speech: false });
    stop = startGenerating({ delay: 5 });
  });
  afterEach(() => {
    stop();
    api.restore();
  });

  it('offers a picture, a clip and narration, a picture first', async () => {
    const { el, add } = await mount();
    const kinds = [...el.querySelectorAll('.generate-create-kinds button')];
    expect(kinds.map((b) => b.textContent.trim())).to.deep.equal(['Picture', 'Clip', 'Narration']);
    expect(kinds.map((b) => b.getAttribute('aria-pressed'))).to.deep.equal([
      'true',
      'false',
      'false',
    ]);
    expect(el.querySelector('.generate-create-words .field-label').textContent).to.equal(
      'Describe the picture',
    );
    expect(add().disabled).to.equal(false);
    expect(el.querySelector('generate-connected')).to.not.equal(null);
  });

  it('with nothing connected it says so in the server’s words and adds a stand-in', async () => {
    const { el, type, add } = await mount();
    const note = el.querySelector('.generate-create-cannot');
    expect(note.querySelector('strong').textContent).to.equal(
      'Nothing connected can make a picture yet',
    );
    expect(note.querySelector('.generate-create-reason').textContent).to.equal(NO_COMFY);
    expect(note.textContent).to.contain('It is added as a stand-in');
    expect(add().textContent.trim()).to.equal('Add picture as a stand-in');
    type('a red fox in snow');
    setTimeout(() => add().click());
    const { detail } = await oneEvent(el, 'generate-status');
    expect(detail.message).to.equal(
      'Added a picture on V1 at 00:00:05:00 — a stand-in until a generator is connected',
    );
    const [clip] = generated();
    expect([clip.generate.prompt, generateState(clip), clip.placeholder]).to.deep.equal([
      'a red fox in snow',
      'standin',
      false,
    ]);
    await settle();
    expect(el.querySelector('textarea').value).to.equal('', 'the box is ready for the next');
    expect(api.calls.some((call) => call.path === '/api/generate')).to.equal(false);
    undo();
    expect([generated().length, canUndo()]).to.deep.equal([0, false]);
  });

  it('with a generator the one button generates', async () => {
    let asked = null;
    serve(
      { comfy: true },
      {
        'POST /api/generate': (body) => {
          asked = body;
          return [202, { jobId: 'j1' }];
        },
        'GET /api/jobs/j1': { id: 'j1', type: 'generate', status: 'complete', log: [] },
        'GET /api/jobs/j1/result': () => madeFor(asked.generate, { clipId: asked.clipId }),
      },
    );
    const { el, type, add } = await mount();
    expect(el.querySelector('.generate-create-cannot')).to.equal(null);
    expect(add().textContent.trim()).to.equal('Generate picture');
    const box = type('a red fox in snow');
    setTimeout(() =>
      box.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
      ),
    );
    const { detail } = await oneEvent(el, 'generate-status');
    expect(detail.message).to.match(/— generating it now$/);
    await settle(200);
    expect(generateState(generated()[0])).to.equal('ready');
    expect(asked.generate.prompt).to.equal('a red fox in snow');
  });

  it('a clip has a length, and says when the preset makes less', async () => {
    serve({ comfy: true });
    const { el, kind, add } = await mount();
    await kind('video');
    expect(add().textContent.trim()).to.equal('Generate clip');
    const length = el.querySelector('field-number[name="seconds"]');
    expect(length.value).to.equal(5);
    expect(el.querySelector('.generate-create-note').textContent).to.equal(
      '“Wan t2v” makes at most 3 s: the clip will be that long.',
    );
    const presets = [...el.querySelectorAll('.generate-create-choices select option')];
    expect(presets.map((o) => o.textContent.trim())).to.deep.equal([
      'Automatic',
      'Wan t2v',
      'Wan i2v',
    ]);
    length.dispatchEvent(
      new CustomEvent('field-change', {
        detail: { name: 'seconds', value: 2, phase: 'commit' },
        bubbles: true,
      }),
    );
    await settle();
    expect(el.seconds).to.equal(2);
    expect(el.querySelector('.generate-create-note')).to.equal(null);
  });

  it('without a video generator a clip is offered as a stand-in, with why', async () => {
    const { el, kind, add } = await mount();
    await kind('video');
    expect(el.querySelector('.generate-create-cannot strong').textContent).to.equal(
      'Nothing connected can make video yet',
    );
    expect(el.querySelector('.generate-create-reason').textContent).to.contain(
      'No preset makes a video',
    );
    expect(add().textContent.trim()).to.equal('Add clip as a stand-in');
  });

  it('narrates a script of three paragraphs: three clips, captions on, one undo step', async () => {
    serve({ comfy: false, speech: true });
    const { el, kind, type, add } = await mount();
    await kind('speech');
    expect(el.querySelector('speech-voice').voices.length).to.equal(2);
    expect(el.querySelector('.generate-create-captions input').checked).to.equal(true);
    type(SCRIPT);
    await settle();
    expect(el.querySelector('.generate-create-note').textContent).to.match(
      /^3 paragraphs → 3 clips, one after another, about 0:\d\d$/,
    );
    expect(add().textContent.trim()).to.equal('Generate narration');
    el.querySelector('speech-voice select').value = 'bm_george';
    el.querySelector('speech-voice select').dispatchEvent(new Event('change', { bubbles: true }));
    setTimeout(() => add().click());
    const { detail } = await oneEvent(el, 'generate-status');
    expect(detail.message).to.match(
      /^Added 3 narration clips on .+, captions on — generating them now$/,
    );
    const clips = generated();
    expect(clips.map((clip) => clip.generate.text)).to.deep.equal([
      'Every edit starts with a cut.',
      'Then a second paragraph.',
      'And a third.',
    ]);
    expect(clips.every((clip) => clip.generate.voice === 'bm_george')).to.equal(true);
    expect(clips.every((clip) => captionInfo(getDoc(), clip.clipId).on)).to.equal(true);
    undo();
    expect([generated().length, canUndo()]).to.deep.equal([0, false]);
  });

  it('asks for words before it adds anything, and follows a command to narration', async () => {
    const { el, add } = await mount();
    add().click();
    await settle();
    expect(el.querySelector('.generate-create-problem').textContent).to.equal('Describe it first');
    expect(generated().length).to.equal(0);
    createIntent.set({ kind: 'speech', serial: 1 });
    await settle();
    expect(el.kind).to.equal('speech');
    expect(el.querySelector('.generate-create-cannot strong').textContent).to.equal(
      'No speech engine is set up yet',
    );
    expect(el.querySelector('.generate-create-problem')).to.equal(null);
  });
});
