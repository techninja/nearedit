import { fixture, expect } from '@open-wc/testing';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { attachTake, generateState, insertGenerated, toggleTrackLock } from '#utils/edl/index.js';
import { FOREST, carded, made } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import { newClipIds } from '#utils/edl/selection.js';
import { canUndo, edit, getDoc, loadDoc, undo } from '#utils/editor/session.js';
import { checkConnected, resetConnected } from '#utils/generateUi/connected.js';
import { resetTakeMeta } from '#utils/generateUi/meta.js';
import { startGenerating } from '#utils/generateUi/runtime.js';
import { noteClip, resetGenerateJobs } from '#utils/generateUi/state.js';
import { NO_COMFY, madeFor, serverRoutes } from '#utils/generateUi/testkit.js';
import { inspectorModel } from '#utils/inspector/model.js';
import { mockApi, settle } from '#utils/ui/testing/mockApi.js';
import './generate-inspector.js';

let id = '';
const clip = (clipId = id) => findClip(getDoc(), clipId).clip;
const running = {
  status: 'running',
  progress: 40,
  message: 'KSampler: 8 of 20',
  jobId: 'j1',
  ahead: 0,
};

async function mount(selection = [id]) {
  const el = await fixture(`<div><generate-inspector></generate-inspector></div>`);
  const group = el.querySelector('generate-inspector');
  const show = async (ms) => {
    group.model = inspectorModel(getDoc(), selection, 0);
    await settle(ms);
  };
  await show();
  const button = (text) =>
    [...group.querySelectorAll('button')].find((b) => b.textContent.includes(text));
  const line = () => group.querySelector('.generate-inspector-text')?.textContent;
  const stage = () => group.querySelector('.generate-inspector-status')?.dataset.stage;
  const box = (name) => group.querySelector(`[data-name="generate.${name}"]`);
  const change = async (name, value) => {
    box(name).value = value;
    box(name).dispatchEvent(new Event('change', { bubbles: true }));
    await show();
  };
  return { el, group, show, button, line, stage, box, change };
}

describe('generate-inspector', () => {
  let api;
  let stop = () => {};
  let job = { status: 'running', progress: 40, log: ['KSampler: 8 of 20'] };
  const serve = async (has, more = {}) => {
    api?.restore();
    resetConnected();
    api = mockApi({
      ...serverRoutes(has),
      'POST /api/generate': [202, { jobId: 'j1' }],
      'GET /api/jobs/j1': () => ({ id: 'j1', type: 'generate', ...job }),
      'GET /api/jobs/j1/result': () => madeFor(clip().generate, { clipId: id }),
      'DELETE /api/jobs/j1': [204, null],
      'GET /api/generate/meta': { request: { ...FOREST, settings: {} } },
      ...more,
    });
    await checkConnected();
  };
  beforeEach(async () => {
    const start = carded();
    id = start.id;
    loadDoc(start.edl);
    resetGenerateJobs();
    resetTakeMeta();
    job = { status: 'running', progress: 40, log: ['KSampler: 8 of 20'] };
    await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1' });
    await serve({ comfy: true, speech: true });
  });
  afterEach(() => {
    stop();
    stop = () => {};
    api.restore();
  });

  it('shows for generated clips only', async () => {
    const { group } = await mount(['film']);
    expect(group.children.length).to.equal(0);
    const shown = await mount();
    expect(shown.group.querySelector('.generate-inspector-head').textContent.trim()).to.equal(
      'Generated picture',
    );
  });

  it('says a stand-in is a stand-in, and generates when asked: progress, cancel, ready', async () => {
    stop = startGenerating({ delay: 5 });
    const { group, show, button, line, stage, box } = await mount();
    expect([stage(), line()]).to.deep.equal(['standin', 'Stand-in — nothing generated yet']);
    expect(box('prompt').value).to.equal(FOREST.prompt);
    expect(group.querySelector('[role="progressbar"]')).to.equal(null);
    button('Generate').click();
    await show(150);
    expect([stage(), line()]).to.deep.equal(['making', 'Generating — 40 % · KSampler: 8 of 20']);
    const bar = group.querySelector('[role="progressbar"]');
    expect(bar.getAttribute('aria-valuenow')).to.equal('40');
    expect(bar.querySelector('.progress-bar').style.width).to.equal('40%');
    expect(button('Generate')).to.equal(undefined);
    button('Cancel').click();
    await show(150);
    expect([stage(), line()]).to.deep.equal(['cancelled', 'Cancelled — nothing was generated']);
    expect(api.calls.some((call) => call.method === 'DELETE')).to.equal(true);
    job = { status: 'complete', progress: 100, log: [] };
    button('Generate').click();
    await settle(250);
    await show();
    expect([stage(), line(), generateState(clip())]).to.deep.equal(['ready', 'Ready', 'ready']);
    expect(group.querySelector('generate-takes .generate-takes-label').textContent).to.equal(
      'Take 1',
    );
    expect(canUndo()).to.equal(false, 'generating is no undo step');
  });

  it('says where a clip is in the queue, and why a generation failed', async () => {
    const { line, stage, button } = await mount();
    noteClip(id, { ...running, status: 'queued', progress: 0, message: '', ahead: 2 });
    await settle();
    expect(line()).to.equal('Waiting — 2 generations before this one');
    noteClip(id, { ...running, status: 'error', message: 'the model file is not installed' });
    await settle();
    expect([stage(), line()]).to.deep.equal(['failed', 'Failed — the model file is not installed']);
    expect(button('Try again')).to.not.equal(undefined);
  });

  it('marks the clip out of date when its words change, and says what changed', async () => {
    const ready = made();
    id = ready.id;
    loadDoc(ready.edl);
    const { line, stage, change, button } = await mount();
    expect(line()).to.equal('Ready');
    await change('prompt', 'a lake at night');
    await settle(100);
    expect([clip().generate.prompt, generateState(clip())]).to.deep.equal([
      'a lake at night',
      'stale',
    ]);
    expect([stage(), line()]).to.deep.equal(['stale', 'Out of date — the prompt changed']);
    expect(api.calls.find((call) => call.path === '/api/generate/meta').query.key).to.equal(
      clip().generate.takes[0].key,
    );
    expect(button('Generate again')).to.not.equal(undefined);
    expect(api.calls.some((call) => call.path === '/api/generate')).to.equal(
      false,
      'nothing by itself',
    );
    undo();
    expect([generateState(clip()), canUndo()]).to.deep.equal(['ready', false]);
  });

  it('says why nothing can make it, in the server’s words, and looks again when asked', async () => {
    await serve({ comfy: false });
    const { group, line, button } = await mount();
    expect(line()).to.equal('Stand-in — nothing connected can make this picture');
    expect(group.querySelector('.generate-inspector-reason').textContent).to.equal(NO_COMFY);
    expect(group.querySelector('.generate-inspector-why').textContent).to.contain(
      'docs/app-spec/GENERATE-SETUP.md',
    );
    expect(button('Generate')).to.equal(undefined);
    api.restore();
    api = mockApi(serverRoutes({ comfy: true }));
    button('Check again').click();
    await settle();
    expect(api.calls[0].query).to.deep.equal({ fresh: '' });
    expect(line()).to.equal('Stand-in — nothing generated yet');
    expect(button('Generate')).to.not.equal(undefined);
  });

  it('offers the presets and builds the knobs of the one in use; a seed can be rolled', async () => {
    const { group, change, button, show } = await mount();
    const presets = [...group.querySelectorAll('[data-name="generate.preset"] option')];
    expect(presets.map((o) => o.textContent.trim())).to.deep.equal([
      'Automatic — Still picture',
      'Still picture',
    ]);
    const steps = group.querySelector('field-number[name="generate.settings.steps"]');
    expect([steps.label, steps.value]).to.deep.equal(['Steps', 25]);
    expect(group.querySelector('[data-name="generate.settings.sampler"]').value).to.equal('euler');
    steps.dispatchEvent(
      new CustomEvent('field-change', {
        detail: { name: 'generate.settings.steps', value: 30, phase: 'commit' },
        bubbles: true,
      }),
    );
    await change('negative', 'people');
    await change('settings.sampler', 'ddim');
    expect(clip().generate.settings).to.deep.equal({ steps: 30, sampler: 'ddim' });
    await change('preset', 'still');
    expect(clip().generate.preset).to.equal('still');
    expect(clip().generate.negative).to.equal('people');
    const before = clip().generate.seed;
    button('').closest('generate-inspector').querySelector('[aria-label="Another seed"]').click();
    await show();
    expect(clip().generate.seed).to.not.equal(before);
    expect(group.querySelector('field-number[name="generate.seed"]').value).to.equal(
      clip().generate.seed,
    );
  });

  it('asks for another take, and animates a picture where a preset can', async () => {
    const ready = made();
    id = ready.id;
    loadDoc(ready.edl);
    stop = startGenerating({ delay: 5 });
    const { button, show, line } = await mount();
    button('Another take').click();
    await show(150);
    expect(line()).to.contain('Generating — 40 %');
    expect(clip().generate.seed).to.not.equal(FOREST.seed);
    expect(api.calls.filter((call) => call.path === '/api/generate').length).to.equal(1);
    stop();
    loadDoc(ready.edl);
    resetGenerateJobs();
    stop = startGenerating({ delay: 5 });
    await show();
    const animate = button('Animate this picture');
    expect(animate.title).to.equal('Make a clip that begins from this picture, with “Wan i2v”');
    animate.click();
    await show(150);
    const { kind, preset, start } = clip().generate;
    expect([kind, preset, start]).to.deep.equal([
      'video',
      'i2v',
      ready.edl && clip().generate.takes[0].file,
    ]);
    expect(clip().transform.kenBurns.enabled).to.equal(false);
    expect(
      api.calls.filter((call) => call.path === '/api/generate').at(-1).body.generate.start,
    ).to.equal(start);
  });

  it('gives narration its text, a voice to hear and a speed; a choice goes to every selected clip', async () => {
    const before = getDoc();
    const say = (text, time) => (doc) =>
      insertGenerated(doc, { kind: 'speech', text, voice: 'af_heart' }, { time, duration: 2 });
    edit((doc) => say('And a third.', 9)(say('Every edit starts with a cut.', 6)(doc)));
    const [one, two] = newClipIds(before, getDoc());
    id = one;
    const single = await mount([one]);
    expect(single.group.querySelector('.generate-inspector-head').textContent.trim()).to.equal(
      'Narration',
    );
    expect(single.box('text').value).to.equal('Every edit starts with a cut.');
    expect(single.group.querySelector('speech-voice').value).to.equal('af_heart');
    expect(single.group.querySelector('field-number[name="generate.speed"]').value).to.equal(1);
    expect(single.group.querySelector('.generate-inspector-more')).to.equal(null);
    await single.change('text', 'Every edit starts with a choice.');
    expect(clip(one).generate.text).to.equal('Every edit starts with a choice.');
    const both = await mount([one, two]);
    expect(both.group.querySelector('.generate-inspector-head').textContent.trim()).to.equal(
      '2 generated — narration',
    );
    expect(both.box('text')).to.equal(null);
    expect(both.button('Generate 2')).to.not.equal(undefined);
    both.group.querySelector('speech-voice select').value = 'bm_george';
    both.group
      .querySelector('speech-voice select')
      .dispatchEvent(new Event('change', { bubbles: true }));
    await both.show();
    expect([clip(one).generate.voice, clip(two).generate.voice]).to.deep.equal([
      'bm_george',
      'bm_george',
    ]);
  });

  it('leaves a clip on a locked track alone', async () => {
    edit((doc) => attachTake(doc, madeFor(FOREST)));
    const { trackId } = findClip(getDoc(), id).track;
    edit((doc) => toggleTrackLock(doc, trackId));
    const { box, group } = await mount();
    expect(box('prompt').disabled).to.equal(true);
    expect(group.querySelector('generate-takes').locked).to.equal(true);
  });
});
