import { fixture, expect } from '@open-wc/testing';
import { store } from 'hybrids';
import ViewState from '#store/ViewState.js';
import { attachTake, generateState, updateGenerate } from '#utils/edl/index.js';
import { FOREST, carded, made } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import { canUndo, getDoc, loadDoc, undo } from '#utils/editor/session.js';
import { listenState, stopListening } from '#utils/generateUi/listen.js';
import { madeFor } from '#utils/generateUi/testkit.js';
import { mockApi, settle } from '#utils/ui/testing/mockApi.js';
import './generate-takes.js';

let id = '';
const clip = () => findClip(getDoc(), id).clip;
const SPEECH = { kind: 'speech', text: 'Every edit starts with a cut.', voice: 'af_heart' };

/** A clip with two takes: seed 12345, then seed 5 — which plays. */
function twoTakes() {
  const fixture = made();
  id = fixture.id;
  const seeded = updateGenerate(fixture.edl, id, { seed: 5 });
  loadDoc(attachTake(seeded, madeFor({ ...FOREST, seed: 5 })));
}

async function mount() {
  const el = await fixture(`<generate-takes></generate-takes>`);
  const show = async () => {
    el.clip = clip();
    await settle();
  };
  await show();
  const tiles = () => [...el.querySelectorAll('.generate-takes-take')];
  return { el, show, tiles };
}

describe('generate-takes', () => {
  let api;
  beforeEach(async () => {
    stopListening();
    await store.set(ViewState, { ripple: false });
    api = mockApi({ 'GET /api/previews/waveform': { peaks: [0.2, 0.8, 0.4], duration: 3 } });
  });
  afterEach(() => api.restore());

  it('shows the stand-in of a clip nothing was generated for, with nothing to remove', async () => {
    const fixture = carded();
    id = fixture.id;
    loadDoc(fixture.edl);
    const { tiles } = await mount();
    expect(tiles().length).to.equal(1);
    const [card] = tiles();
    expect(card.dataset.standin).to.equal('true');
    expect(card.querySelector('.generate-takes-label').textContent).to.equal('Stand-in');
    expect(card.querySelector('img').getAttribute('src')).to.contain('/api/media/file?path=');
    expect(card.querySelector('.generate-takes-remove')).to.equal(null);
    expect(card.querySelector('.generate-takes-choose').getAttribute('aria-pressed')).to.equal(
      'true',
    );
  });

  it('marks the take that plays, and plays another when it is pressed: one undo step', async () => {
    twoTakes();
    const { show, tiles } = await mount();
    const pressed = () =>
      tiles().map((tile) =>
        tile.querySelector('.generate-takes-choose').getAttribute('aria-pressed'),
      );
    expect(tiles().map((tile) => tile.textContent.trim())).to.deep.equal(['Take 1', 'Take 2']);
    expect(pressed()).to.deep.equal(['false', 'true']);
    expect(tiles()[0].querySelector('.generate-takes-choose').title).to.equal(
      'Seed 12345 · Test Diffusion 1 · 1280 × 720',
    );
    tiles()[0].querySelector('.generate-takes-choose').click();
    await show();
    expect(pressed()).to.deep.equal(['true', 'false']);
    expect([clip().generate.take, clip().generate.seed, generateState(clip())]).to.deep.equal([
      0,
      12345,
      'ready',
    ]);
    undo();
    expect(clip().generate.take).to.equal(1);
  });

  it('removes a take from the clip; the other one plays', async () => {
    twoTakes();
    const { show, tiles } = await mount();
    tiles()[1].querySelector('.generate-takes-remove').click();
    await show();
    expect(tiles().length).to.equal(1);
    expect([clip().generate.takes.length, clip().generate.takes[0].seed]).to.deep.equal([1, 12345]);
    expect(canUndo()).to.equal(true);
    undo();
    expect(clip().generate.takes.length).to.equal(2);
  });

  it('leaves the takes of a clip on a locked track alone', async () => {
    twoTakes();
    const { el, tiles } = await mount();
    el.locked = true;
    await settle();
    const buttons = tiles().flatMap((tile) => [...tile.querySelectorAll('button')]);
    expect(buttons.every((button) => button.disabled)).to.equal(true);
  });

  it('shows narration as a waveform that can be heard', async () => {
    const original = globalThis.Audio;
    const played = [];
    globalThis.Audio = class extends EventTarget {
      constructor(src) {
        super();
        played.push(src);
      }
      async play() {}
      pause() {}
    };
    const take = madeFor(SPEECH, { duration: 3, backend: 'kokoro', width: 0, height: 0 });
    const el = await fixture(`<generate-takes></generate-takes>`);
    el.clip = { clipId: 'say', generate: { ...SPEECH, takes: [take], take: 0 } };
    await settle(120);
    const tile = el.querySelector('.generate-takes-take');
    expect(tile.dataset.media).to.equal('audio');
    expect(tile.querySelectorAll('.generate-takes-wave rect').length).to.be.greaterThan(1);
    expect(api.calls[0].query.path).to.equal(take.file);
    const listen = tile.querySelector('.generate-takes-listen');
    expect(listen.getAttribute('aria-label')).to.equal('Hear Take 1');
    listen.click();
    await settle();
    expect(listenState.get().owner).to.equal(`take:${take.file}`);
    expect(played[0]).to.contain('/api/media/file?path=');
    expect(listen.getAttribute('aria-label')).to.equal('Stop Take 1');
    listen.click();
    await settle();
    expect(listenState.get().owner).to.equal('');
    globalThis.Audio = original;
  });
});
