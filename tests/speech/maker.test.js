/**
 * Narration through the generate framework — planned, made, kept and
 * found again like any generated clip: the stand-in (silence of the length
 * the text takes, with its words where they are expected), a take from an
 * engine with its transcript in the sidecar, the key and what it is made
 * of, and what is refused. The engines here are stand-ins: the pretend
 * worker, the pretend program, the stand-in server (which also plays the
 * transcriber, so the timing of words is followed all the way).
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { makeGenerated } from '../../src/api/generate/index.js';
import { estimateSpeech } from '../../src/utils/generate/speech.js';
import * as kit from './kit.js';

const TEXT = 'Every edit starts with a cut. In 1998, Dr. Smith agreed.';
const SAID = { kind: 'speech', text: TEXT, voice: 'af_heart', speed: 1, engine: '' };

describe('speech as a kind of generated clip', () => {
  let box;
  let stub;
  before(async () => {
    box = kit.speechSandbox('speech-maker');
    stub = await kit.startSpeechStub();
  });
  afterEach(() => box.reset());
  after(async () => {
    await stub.close();
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('stands in as silence of the length the text takes, with its words where they are expected', async () => {
    const planned = await kit.plan(box, SAID, { standin: true });
    assert.deepEqual(
      [planned.backend.id, planned.request.basis],
      ['standin', 'standin|silence-1|0x0|0f@0|'],
    );
    const silence = await makeGenerated(planned);
    const { file: _f, key: _k, ...rest } = silence;
    assert.deepEqual(rest, {
      ...{ kind: 'speech', width: 0, height: 0, duration: estimateSpeech(TEXT), seed: 0 },
      ...{ backend: 'standin', preset: '', cached: false, standIn: true },
      ...{ basis: 'standin|silence-1|0x0|0f@0|', model: '', license: '', note: '', clipId: '' },
    });
    assert.equal(silence.file, join(box.made, `${silence.key}.wav`));
    const sidecar = kit.sidecarOf(silence.file);
    assert.deepEqual(
      sidecar.transcript.map((one) => one.word),
      TEXT.split(' '),
    );
    assert.deepEqual(
      [sidecar.transcriptProvider, sidecar.segments.length, sidecar.source],
      ['estimate', 2, undefined],
    );
    assert.ok(sidecar.transcript.at(-1).end <= silence.duration);
    // Slower speech stands in for longer; an empty text still stands in.
    const slow = await makeGenerated(
      await kit.plan(box, { ...SAID, speed: 0.5 }, { standin: true }),
    );
    assert.ok(Math.abs(slow.duration - estimateSpeech(TEXT, 0.5)) < 0.001 && slow.duration > 7);
    const empty = await makeGenerated(
      await kit.plan(box, { kind: 'speech', text: '' }, { standin: true }),
    );
    assert.deepEqual([empty.duration, kit.sidecarOf(empty.file).transcript], [0.5, []]);
  });

  it('is made by the built-in engine, with the engine’s own time for every typed word', async () => {
    kit.useWorker(box);
    const planned = await kit.plan(box, SAID, { clipId: 'c7' });
    assert.match(planned.request.basis, /^kokoro\|kokoro-[0-9a-f]{12}\/9\.9\.9\/w1\|0x0\|0f@0\|$/);
    const heard = [];
    const made = await makeGenerated({ ...planned, onProgress: (f, m) => void heard.push([f, m]) });
    assert.deepEqual(heard, [
      [0.01 * 0.9, 'Loading the voice model'],
      [0.05 * 0.9, 'Speaking as af_heart'],
      [0.95 * 0.9, 'Spoke 1 of 1 passages'],
    ]);
    assert.deepEqual(
      [made.kind, made.backend, made.preset, made.standIn, made.clipId, made.seed],
      ['speech', 'kokoro', 'kokoro', false, 'c7', 0],
    );
    assert.deepEqual(
      [made.model, made.license, made.note],
      ['Kokoro — af_heart', 'Apache 2.0', ''],
    );
    assert.ok(Math.abs(made.duration - 3.05) < 0.05, 'the length is what was said');
    const sidecar = kit.sidecarOf(made.file);
    assert.deepEqual(
      sidecar.transcript.map((one) => one.word),
      TEXT.split(' '),
      'the words as typed, marks and all',
    );
    assert.deepEqual(sidecar.transcript[6], { word: 'In', start: 1.6, end: 1.8 });
    assert.deepEqual(
      sidecar.segments.map((one) => one.text),
      ['Every edit starts with a cut.', 'In 1998, Dr. Smith agreed.'],
    );
    assert.deepEqual([sidecar.language, sidecar.transcriptProvider], ['en', 'kokoro']);
    assert.deepEqual(sidecar.source, {
      ...{ title: 'AI-generated voice', creator: 'Kokoro — af_heart', provider: 'generated' },
      license: 'Apache 2.0',
    });
    // The same description never runs twice; another voice, speed or text is another file.
    assert.equal((await makeGenerated(await kit.plan(box, SAID))).cached, true);
    const keys = await Promise.all(
      [{ voice: 'af_bella' }, { speed: 1.1 }, { text: `${TEXT} Yes.` }].map(
        async (change) => (await kit.plan(box, { ...SAID, ...change })).request.key,
      ),
    );
    assert.equal(new Set([made.key, ...keys]).size, 4);
  });

  it('gives a clip that names no voice the default, and says in the key which one that was', async () => {
    kit.useWorker(box);
    const unnamed = await kit.plan(box, { ...SAID, voice: '' });
    assert.match(unnamed.request.basis, /\/w1\/af_heart\|0x0/);
    process.env.SPEECH_VOICE = 'bm_george';
    const preferred = await kit.plan(box, { ...SAID, voice: '' });
    assert.match(preferred.request.basis, /\/w1\/bm_george\|0x0/);
    assert.notEqual(preferred.request.key, unnamed.request.key);
    const made = await makeGenerated(preferred);
    assert.equal(made.model, 'Kokoro — bm_george');
    process.env.SPEECH_VOICE = 'zz_nobody';
    assert.match((await kit.plan(box, { ...SAID, voice: '' })).request.basis, /\/af_heart\|/);
  });

  it('has the words of an engine without a clock timed by the transcriber, on the typed text', async () => {
    Object.assign(process.env, { SPEECH_PROVIDER: 'openai', SPEECH_URL: stub.url });
    Object.assign(process.env, { TRANSCRIBE_PROVIDER: 'openai', TRANSCRIBE_URL: stub.url });
    // The recogniser spells what it hears its own way.
    stub.behave.hear = (words) =>
      words.flatMap((word) => {
        const plain = word.toLowerCase().replace(/[^a-z0-9]/g, '');
        return { 1998: ['nineteen', 'ninety', 'eight'], dr: ['doctor'] }[plain] || [plain];
      });
    const made = await makeGenerated(await kit.plan(box, SAID));
    assert.deepEqual([made.backend, made.model, made.license], ['openai', 'tts-1 — af_heart', '']);
    assert.equal(stub.heard, 1, 'it listened once');
    const sidecar = kit.sidecarOf(made.file);
    assert.equal(sidecar.transcriptProvider, 'openai+text');
    assert.deepEqual(
      sidecar.transcript.map((one) => one.word),
      TEXT.split(' '),
      'the words are the typed ones, not what was heard',
    );
    const at = (/** @type {string} */ word) => sidecar.transcript.find((one) => one.word === word);
    assert.deepEqual(at('In'), { word: 'In', start: 1.5, end: 1.7 });
    assert.deepEqual(
      [at('1998,').start, at('Dr.').end],
      [1.75, 2.7],
      'what was heard there, shared',
    );
    assert.deepEqual(at('Smith'), { word: 'Smith', start: 2.75, end: 2.95 });
    assert.equal(sidecar.source.creator, 'tts-1 — af_heart');
  });

  it('spreads the words by their length where nobody can listen, and says so', async () => {
    kit.useSpeaker();
    const made = await makeGenerated(await kit.plan(box, { ...SAID, voice: 'wren' }));
    assert.match(made.note, /^The times of the words are spread by their length \(this engine/);
    const sidecar = kit.sidecarOf(made.file);
    assert.deepEqual([sidecar.transcriptProvider, sidecar.language], ['spread', 'en']);
    assert.equal(sidecar.transcript.length, 11);
    assert.ok(sidecar.transcript.at(-1).end <= made.duration);
    assert.equal(made.model, 'Pretend Voice');
    // A program that knows its own times is believed.
    kit.useSpeaker('--timed --credit');
    const timed = await makeGenerated(await kit.plan(box, { ...SAID, voice: 'robin' }));
    assert.equal(kit.sidecarOf(timed.file).transcriptProvider, 'command');
    assert.deepEqual(
      [timed.model, timed.license, timed.note],
      ['Pretend Voice 2', 'CC0', 'made by a pretend program'],
    );
  });

  it('refuses before anything runs: no text, an unknown voice or engine, nothing that can speak', async () => {
    const refused = async (/** @type {any} */ generate) =>
      kit.plan(box, generate).then(
        () => assert.fail('planned'),
        (err) => [err.status, err.message, err.fields],
      );
    assert.deepEqual(await refused({ ...SAID, text: '  ' }), [
      422,
      'Invalid generate.text',
      { 'generate.text': 'Say what to make' },
    ]);
    const [status, message] = await refused(SAID);
    assert.deepEqual(
      [status, /^No model at .*: npm run install-speech$/.test(message)],
      [503, true],
    );
    process.env.SPEECH_PROVIDER = 'none';
    assert.deepEqual((await refused(SAID)).slice(0, 2), [
      503,
      'Speech is switched off (SPEECH_PROVIDER=none)',
    ]);
    process.env.SPEECH_PROVIDER = 'auto';
    const [none, why] = await kit.withoutPrograms(box, () => refused(SAID));
    assert.deepEqual([none, /^No speech engine is ready\. No model at /.test(why)], [503, true]);
    assert.equal((await refused({ ...SAID, engine: 'festival' }))[0], 422);
    kit.useWorker(box);
    assert.deepEqual(await refused({ ...SAID, voice: 'zz_nobody' }), [
      422,
      '“zz_nobody” is not a voice of Kokoro (built in)',
      { 'generate.voice': 'One of its 4 voices: af_heart, af_bella, bm_george, ff_siwis…' },
    ]);
    // A clip may name its engine, whatever SPEECH_PROVIDER says.
    kit.useSpeaker();
    assert.equal((await kit.plan(box, { ...SAID, engine: 'kokoro' })).backend.id, 'kokoro');
  });

  it('leaves nothing behind when the engine fails or is cancelled', async () => {
    kit.useSpeaker('--fail');
    const before = existsSync(box.made) ? readdirSync(box.made).length : 0;
    await assert.rejects(
      makeGenerated(await kit.plan(box, { ...SAID, voice: '', text: 'This fails.' })),
      {
        status: 502,
      },
    );
    kit.useSpeaker('--delay 5000');
    const stop = new AbortController();
    const run = makeGenerated({
      ...(await kit.plan(box, { ...SAID, voice: '', text: 'Too slow.' })),
      signal: stop.signal,
    });
    setTimeout(() => stop.abort(), 200);
    await assert.rejects(run, { killedBy: 'aborted' });
    assert.equal(readdirSync(box.made).length, before);
  });
});
