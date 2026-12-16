import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { updateGenerate } from '#utils/edl/index.js';
import { FOREST, carded, made } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import { madeFor } from '#utils/generate/testkit.js';
import { attachTake } from '#utils/edl/index.js';
import { buildWave } from '#utils/timeline/peaks.js';
import { listenState, listenTo, stopListening } from './listen.js';
import { mediaOf, takeFacts, takeViews } from './takesView.js';
import { hearVoice, resetSamples, voiceSample } from './voiceSample.js';
import { languageName, voiceGroups } from './voices.js';
import { WAVE_BARS, waveSvg } from './waveSvg.js';

/** @type {any[]} Every sound the page "played" */
let played = [];
/** @type {any[]} */
let calls = [];
const before = { Audio: globalThis.Audio, fetch: globalThis.fetch };

/** A player that starts at once and ends when told to. */
class FakeAudio extends EventTarget {
  /** @param {string} src */
  constructor(src) {
    super();
    Object.assign(this, { src, paused: true });
    played.push(this);
  }
  /** @returns {Promise<void>} */
  async play() {
    Object.assign(this, { paused: false });
  }
  /** Stop. */
  pause() {
    Object.assign(this, { paused: true });
  }
}

/** @param {(body: any) => Response} answer */
function server(answer) {
  globalThis.fetch = /** @type {any} */ (
    async (/** @type {string} */ url, /** @type {any} */ init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return answer(JSON.parse(init.body));
    }
  );
}
const wav = () => new Response(new Blob(['RIFF']), { headers: { 'Content-Type': 'audio/wav' } });

beforeEach(() => {
  [played, calls] = [[], []];
  Object.assign(globalThis, { Audio: FakeAudio });
  stopListening();
  resetSamples();
  listenState.set({ problem: '', failed: '' });
});
afterEach(() => Object.assign(globalThis, before));

describe('hearing a voice before choosing it', () => {
  it('fetches the sample once, plays it, and stops it when asked again', async () => {
    server(wav);
    await hearVoice('af_heart');
    assert.deepEqual(calls, [{ url: '/api/speech/sample', body: { voice: 'af_heart' } }]);
    assert.match(played[0].src, /^blob:/);
    assert.deepEqual(
      [listenState.get().owner, listenState.get().loading],
      ['voice:af_heart', false],
    );
    await hearVoice('af_heart');
    assert.deepEqual(
      [listenState.get().owner, played[0].paused],
      ['', true],
      'the same button stops it',
    );
    await hearVoice('af_heart');
    assert.equal(calls.length, 1, 'the sample is kept');
    played[1].dispatchEvent(new Event('ended'));
    assert.equal(listenState.get().owner, '', 'it ends by itself');
  });

  it('plays one sound at a time', async () => {
    server(wav);
    await hearVoice('af_heart');
    await listenTo('take:/p/a.wav', () => '/api/media/file?path=%2Fp%2Fa.wav');
    assert.equal(played[0].paused, true);
    assert.deepEqual(
      [listenState.get().owner, played[1].src],
      ['take:/p/a.wav', '/api/media/file?path=%2Fp%2Fa.wav'],
    );
  });

  it('says why a sample could not be had, in the server’s words', async () => {
    const refusal = { error: 'Invalid voice', fields: { voice: '“zz” is not a voice of Kokoro' } };
    server(
      () =>
        new Response(JSON.stringify(refusal), {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    await assert.rejects(voiceSample('zz'), /“zz” is not a voice of Kokoro/);
    await hearVoice('zz');
    assert.deepEqual(
      { ...listenState.get() },
      { owner: '', loading: false, problem: '“zz” is not a voice of Kokoro', failed: 'voice:zz' },
    );
  });

  it('takes a sample the server names instead of sending', async () => {
    server(() => Response.json({ file: '/p/.nearedit/speech/sample.wav' }));
    assert.equal(
      await voiceSample('x'),
      '/api/media/file?path=%2Fp%2F.nearedit%2Fspeech%2Fsample.wav',
    );
  });
});

describe('the voices of an engine', () => {
  it('names languages and groups the voices by them, in the engine’s order', () => {
    assert.deepEqual(['en-US', 'en-GB', 'ja', 'Klingon', ''].map(languageName), [
      'American English',
      'British English',
      'Japanese',
      'Klingon',
      '',
    ]);
    const voice = (/** @type {string} */ id, /** @type {string} */ language) => ({
      id,
      name: id,
      language,
    });
    const groups = voiceGroups([
      voice('a', 'en-US'),
      voice('b', 'en-GB'),
      voice('c', 'en-US'),
      voice('d', ''),
    ]);
    assert.deepEqual(
      groups.map((group) => [group.language, group.voices.map((one) => one.id).join('')]),
      [
        ['American English', 'ac'],
        ['British English', 'b'],
        ['Other voices', 'd'],
      ],
    );
  });
});

describe('the takes of a clip, as the strip shows them', () => {
  it('shows the card of a clip nothing was generated for', () => {
    const { edl, id } = carded();
    const [card] = takeViews(findClip(edl, id).clip);
    assert.deepEqual(
      [card.label, card.standIn, card.playing, card.media],
      ['Stand-in', true, true, 'image'],
    );
    assert.match(card.picture, /^\/api\/media\/file\?path=/);
    assert.equal(card.title, 'A stand-in: nothing was generated');
    assert.deepEqual(takeViews({}), []);
  });

  it('numbers the takes, marks the one that plays, and says what is known of each', () => {
    const { edl, id } = made();
    const two = attachTake(updateGenerate(edl, id, { seed: 5 }), madeFor({ ...FOREST, seed: 5 }));
    const views = takeViews(findClip(two, id).clip);
    assert.deepEqual(
      views.map((take) => [take.label, take.playing]),
      [
        ['Take 1', false],
        ['Take 2', true],
      ],
    );
    assert.equal(views[0].title, 'Seed 12345 · Test Diffusion 1 · 1280 × 720');
    assert.equal(
      takeFacts({ seed: 0, model: 'Kokoro', width: 0, height: 0, duration: 6.44 }),
      'Kokoro · 6.4 s',
    );
    assert.deepEqual(['a.wav', 'a.MP4', 'a.webp'].map(mediaOf), ['audio', 'video', 'image']);
    const video = takeViews({
      generate: { takes: [{ key: 'k', file: '/p/k.mp4', duration: 2 }], take: 0 },
    });
    assert.equal(video[0].picture, '/api/previews/frame?path=%2Fp%2Fk.mp4&time=0&height=120');
  });

  it('draws narration as bars, and a flat line while there is nothing to draw', () => {
    const wave = buildWave(
      Array.from({ length: 400 }, (_, i) => (i % 40) / 40),
      100,
    );
    const svg = waveSvg(wave, 4);
    assert.equal(svg.match(/<rect /g).length, WAVE_BARS);
    assert.match(svg, /fill="currentColor"/);
    assert.equal(waveSvg(null, 4).match(/<rect /g).length, 1);
  });
});
