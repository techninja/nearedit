import { fixture, expect, oneEvent } from '@open-wc/testing';
import { listenState, stopListening } from '#utils/generateUi/listen.js';
import { VOICES } from '#utils/generateUi/testkit.js';
import { resetSamples } from '#utils/generateUi/voiceSample.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './speech-voice.js';

/** A player that starts at once: a click made by a test is not a person's. */
class FakeAudio extends EventTarget {
  constructor(src) {
    super();
    this.src = src;
  }
  async play() {}
  pause() {}
}
const wav = () => new Response(new Blob(['RIFF']), { headers: { 'Content-Type': 'audio/wav' } });

async function mount(props = {}) {
  const el = await fixture(`<speech-voice name="generate.voice"></speech-voice>`);
  Object.assign(el, { voices: VOICES, fallback: 'af_heart', ...props });
  await settle();
  const options = () => [...el.querySelectorAll('option')].map((o) => o.textContent.trim());
  return { el, options, sample: () => el.querySelector('.speech-voice-sample') };
}

describe('speech-voice', () => {
  const original = { fetch: globalThis.fetch, Audio: globalThis.Audio };
  let asked = [];
  let answer = wav;
  beforeEach(() => {
    asked = [];
    answer = wav;
    globalThis.Audio = FakeAudio;
    resetSamples();
    stopListening();
    listenState.set({ problem: '', failed: '' });
    globalThis.fetch = async (url, init) => {
      asked.push([String(url), JSON.parse(init.body)]);
      return answer();
    };
  });
  afterEach(() => {
    stopListening();
    Object.assign(globalThis, original);
  });

  it('lists the voices by name and language, the usual one first', async () => {
    const { el, options } = await mount();
    expect(options()).to.deep.equal(['The usual voice — Heart', 'Heart', 'George']);
    const groups = [...el.querySelectorAll('optgroup')].map((group) => group.label);
    expect(groups).to.deep.equal(['American English', 'British English']);
    expect(el.querySelector('select').value).to.equal('');
    el.value = 'bm_george';
    await settle();
    expect(el.querySelector('select').value).to.equal('bm_george');
  });

  it('reports a choice like an inspector field', async () => {
    const { el } = await mount();
    const select = el.querySelector('select');
    select.value = 'bm_george';
    setTimeout(() => select.dispatchEvent(new Event('change', { bubbles: true })));
    const { detail } = await oneEvent(el, 'field-change');
    expect(detail).to.deep.equal({ name: 'generate.voice', value: 'bm_george', phase: 'commit' });
  });

  it('plays a sample of the chosen voice, fetched once, and stops it', async () => {
    const { el, sample } = await mount({ value: 'bm_george' });
    expect(sample().textContent.trim()).to.equal('Hear a sample');
    sample().click();
    await settle(200);
    expect(asked).to.deep.equal([['/api/speech/sample', { voice: 'bm_george' }]]);
    expect(listenState.get().owner).to.equal('voice:bm_george');
    expect([sample().getAttribute('aria-pressed'), sample().textContent.trim()]).to.deep.equal([
      'true',
      'Stop',
    ]);
    sample().click();
    await settle();
    expect(sample().getAttribute('aria-pressed')).to.equal('false');
    el.value = '';
    await settle();
    sample().click();
    await settle(200);
    expect(asked.at(-1)[1]).to.deep.equal({ voice: 'af_heart' }, 'no voice chosen: the usual one');
  });

  it('says why there is no sample, in the server’s words', async () => {
    const refusal = { error: 'No speech engine is ready. npm run install-speech' };
    answer = () =>
      new Response(JSON.stringify(refusal), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    const { el, sample } = await mount();
    sample().click();
    await settle(150);
    expect(el.querySelector('.speech-voice-problem').textContent.trim()).to.equal(refusal.error);
    expect(sample().getAttribute('aria-pressed')).to.equal('false');
  });

  it('keeps a voice of another engine, takes a typed one, and says when there are none', async () => {
    const { el, options } = await mount({ value: 'alloy' });
    expect(options()[1]).to.equal('alloy — not a voice of this engine');
    expect(el.querySelector('select').value).to.equal('alloy');
    Object.assign(el, { voices: [], fallback: '' });
    await settle();
    expect(options()).to.deep.equal(
      ['No voices', 'alloy'],
      'without an engine the voice still shows',
    );
    expect(el.querySelector('select').value).to.equal('alloy');
    el.value = '';
    await settle();
    expect(options()).to.deep.equal(['No voices']);
    expect([
      el.querySelector('select').disabled,
      el.querySelector('button').disabled,
    ]).to.deep.equal([true, true]);
    el.free = true;
    await settle();
    const box = el.querySelector('input[type="text"]');
    box.value = ' nova ';
    setTimeout(() => box.dispatchEvent(new Event('change', { bubbles: true })));
    const { detail } = await oneEvent(el, 'field-change');
    expect(detail.value).to.equal('nova');
  });
});
