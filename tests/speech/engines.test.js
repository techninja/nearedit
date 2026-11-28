/**
 * Every speech engine against a stand-in for what it talks to: the
 * built-in one against a pretend worker in place of Python and the model,
 * the server one against a stand-in for `/v1/audio/speech`, the user's
 * program against a pretend one that really speaks the protocol. (The
 * voice of the operating system is `system.test.js`; the real model is
 * `real.test.js`.) What is checked is each engine's own part: what it
 * asks, what it makes of the answers, and how it says what went wrong.
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { command, kokoro, openai } from '../../src/api/speech/index.js';
import * as kit from './kit.js';

const SAID = { text: 'Every edit starts with a cut.', voice: '', speed: 1 };
const seconds = (/** @type {string} */ file) => {
  const probe = ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file];
  return Number(execFileSync('ffprobe', probe, { encoding: 'utf8' }));
};

describe('speech engines', () => {
  let box;
  let dir;
  const context = (more = {}) => {
    dir = mkdtempSync(join(box.root, 'run-'));
    return { dir, ...more };
  };
  before(() => {
    box = kit.speechSandbox('speech-engines');
  });
  afterEach(() => box.reset());
  after(() => box.cleanup());

  describe('kokoro, the built-in worker', () => {
    it('says what is missing, and how to get it, step by step', async () => {
      const none = await kokoro.state();
      assert.equal(none.available, false);
      assert.match(
        none.reason,
        /^No model at .*models.kokoro-v1\.0\.onnx: npm run install-speech$/,
      );
      const files = kit.useWorker(box, { voices: false });
      assert.match((await kokoro.state()).reason, /^No voices file at .*voices-test\.bin: put the/);
      kit.useWorker(box);
      process.env.SPEECH_PYTHON = join(box.root, 'no-python');
      assert.match((await kokoro.state()).reason, /^No Python at ".*no-python": set SPEECH_PYTHON/);
      process.env.SPEECH_PYTHON = files.python;
      process.env.FAKE_SPEECH = 'missing';
      assert.equal(
        (await kokoro.state()).reason,
        `Python at ${files.python} has no kokoro_onnx: ${files.python} -m pip install kokoro-onnx`,
      );
      process.env.FAKE_SPEECH = 'broken';
      assert.match((await kokoro.state()).reason, /^Python says: the model at .* does not load/);
      assert.match((await kokoro.state()).reason, /npm run install-speech -- --force$/);
    });

    it('is ready with a model, names its voices best first, and knows itself by its model', async () => {
      const files = kit.useWorker(box);
      const state = await kokoro.state();
      assert.deepEqual(
        [state.available, state.reason, state.model, state.license, state.timings],
        [true, '', 'Kokoro', 'Apache 2.0', true],
      );
      assert.match(
        state.detail,
        /^Python 3\.12\.0 at .*, kokoro-onnx 9\.9\.9, onnxruntime 1\.0\.0;/,
      );
      assert.match(state.revision, /^kokoro-[0-9a-f]{12}\/9\.9\.9\/w\d+$/);
      assert.deepEqual(state.voices, [
        { id: 'af_heart', name: 'Heart', language: 'en-US', gender: 'female', grade: 'A' },
        { id: 'af_bella', name: 'Bella', language: 'en-US', gender: 'female', grade: 'A-' },
        { id: 'bm_george', name: 'George', language: 'en-GB', gender: 'male', grade: 'C' },
        { id: 'ff_siwis', name: 'Siwis', language: 'fr-FR', gender: 'female', grade: 'B-' },
      ]);
      // Another model is another revision: what it made is made again.
      kit.useWorker(box, { model: 'another model' });
      assert.notEqual((await kokoro.state()).revision, state.revision);
      assert.equal(files.model.endsWith('.onnx'), true);
    });

    it('speaks a text into the folder, with the time of every typed word', async () => {
      kit.useWorker(box);
      const heard = [];
      const onProgress = (/** @type {number} */ f, /** @type {string} */ m) => heard.push([f, m]);
      const spoken = await kokoro.speak({ ...SAID, voice: 'af_heart' }, context({ onProgress }));
      assert.equal(spoken.file, join(dir, 'said.wav'));
      assert.ok(Math.abs(seconds(spoken.file) - 1.8) < 0.05);
      assert.deepEqual(
        spoken.words.map((one) => one.word),
        SAID.text.split(' '),
      );
      assert.deepEqual(spoken.words[1], { word: 'edit', start: 0.35, end: 0.55 });
      assert.deepEqual([spoken.language, spoken.model], ['en', 'Kokoro — af_heart']);
      assert.deepEqual(heard, [
        [0.01, 'Loading the voice model'],
        [0.05, 'Speaking as af_heart'],
        [0.95, 'Spoke 1 of 1 passages'],
      ]);
      const fast = await kokoro.speak({ ...SAID, voice: 'ff_siwis', speed: 2 }, context());
      assert.ok(Math.abs(seconds(fast.file) - 1.05) < 0.05);
      assert.equal(fast.language, 'fr');
    });

    it('refuses in plain words, and stops when it is cancelled', async () => {
      kit.useWorker(box);
      await assert.rejects(kokoro.speak({ ...SAID, voice: 'zz_nobody' }, context()), (err) => {
        assert.deepEqual(
          [err.status, err.message.slice(0, 29)],
          [422, 'No voice called zz_nobody in '],
        );
        return true;
      });
      await assert.rejects(kokoro.speak({ ...SAID, text: ' ', voice: 'af_heart' }, context()), {
        status: 422,
        message: 'The text has nothing that can be said',
      });
      process.env.FAKE_SPEECH = 'untimed';
      const untimed = await kokoro.speak({ ...SAID, voice: 'af_heart' }, context());
      assert.equal(untimed.words, null, 'a model without durations: the caller times the words');
      process.env.FAKE_SPEECH = 'slow';
      const stop = new AbortController();
      const run = kokoro.speak({ ...SAID, voice: 'af_heart' }, context({ signal: stop.signal }));
      setTimeout(() => stop.abort(), 150);
      const started = Date.now();
      await assert.rejects(run, { killedBy: 'aborted' });
      assert.ok(Date.now() - started < 5000, 'the worker was stopped, not waited for');
    });
  });

  describe('openai, a server that answers /v1/audio/speech', () => {
    let stub;
    before(async () => {
      stub = await kit.startSpeechStub();
    });
    after(() => stub.close());
    afterEach(() => Object.assign(stub.behave, { status: 200, garbage: false }));
    const connect = () =>
      Object.assign(process.env, { SPEECH_URL: stub.url, SPEECH_API_KEY: 'sk-test' });

    it('is not there until it is named, and says when nothing answers', async () => {
      assert.match((await openai.state()).reason, /^Set SPEECH_URL to a server that answers/);
      process.env.SPEECH_URL = await kit.deadUrl();
      const gone = await openai.state();
      const { host } = new URL(process.env.SPEECH_URL);
      assert.equal(gone.reason, `The speech server at ${host} does not answer: connection refused`);
    });

    it('lists the voices a server lists, and asks for speech as documented', async () => {
      connect();
      const state = await openai.state();
      assert.deepEqual(
        [state.available, state.detail, state.timings, state.model],
        [true, `tts-1 at ${new URL(stub.url).host}`, false, 'tts-1'],
      );
      assert.deepEqual(state.voices, [
        { id: 'af_heart', name: 'af_heart', language: '' },
        { id: 'af_bella', name: 'Bella', language: '' },
      ]);
      process.env.SPEECH_MODEL = 'kokoro';
      const spoken = await openai.speak({ ...SAID, voice: 'af_bella', speed: 1.25 }, context());
      assert.deepEqual(stub.asked.at(-1), {
        ...{ model: 'kokoro', input: SAID.text, voice: 'af_bella' },
        ...{ response_format: 'wav', speed: 1.25 },
      });
      assert.equal(stub.keys.at(-1), 'Bearer sk-test');
      assert.deepEqual([spoken.file, spoken.words], [join(dir, 'said.wav'), null]);
      assert.ok(Math.abs(seconds(spoken.file) - 6 * kit.WORD_SECONDS * 0.8) < 0.02);
      assert.equal(spoken.model, 'kokoro — af_bella');
      // A path to an .onnx file is the built-in engine's model, not this server's.
      process.env.SPEECH_MODEL = '/models/kokoro-v1.0.onnx';
      assert.match((await openai.state()).revision, /\/tts-1$/);
    });

    it('goes without a voice list where a server has none', async () => {
      connect();
      stub.behave.voices = null;
      assert.deepEqual((await openai.state()).voices, []);
      const asked = stub.asked.length;
      await assert.rejects(openai.speak(SAID, context()), (err) => {
        assert.equal(err.status, 422);
        assert.match(err.message, /lists no voices: name one$/);
        assert.deepEqual(Object.keys(err.fields), ['generate.voice']);
        return true;
      });
      assert.equal(stub.asked.length, asked, 'the server was not asked');
      stub.behave.voices = { voices: ['af_heart'] };
    });

    it('hands on what the server refuses, and what is not a sound', async () => {
      connect();
      stub.behave.status = 400;
      await assert.rejects(openai.speak({ ...SAID, voice: 'nobody' }, context()), (err) => {
        assert.equal(err.status, 502);
        assert.match(err.message, /^The speech server at 127\.0\.0\.1:\d+ refused \(HTTP 400\)$/);
        assert.match(err.detail, /voice nobody not found/);
        return true;
      });
      stub.behave.status = 401;
      await assert.rejects(openai.speak({ ...SAID, voice: 'x' }, context()), (err) => {
        assert.deepEqual([err.status, /check SPEECH_API_KEY$/.test(err.message)], [503, true]);
        return true;
      });
      Object.assign(stub.behave, { status: 200, garbage: true });
      await assert.rejects(openai.speak({ ...SAID, voice: 'x' }, context()), {
        status: 502,
        message: 'The speech server did not answer with a sound file',
      });
      process.env.SPEECH_URL = await kit.deadUrl();
      await assert.rejects(openai.speak({ ...SAID, voice: 'x' }, context()), { status: 503 });
    });
  });

  describe('command, a program of the user’s own', () => {
    it('is asked what it is: its kind, its name, its voices', async () => {
      assert.match((await command.state()).reason, /^Set SPEECH_COMMAND to a program that speaks/);
      const line = kit.useSpeaker();
      const state = await command.state({ fresh: true });
      assert.deepEqual(
        [state.available, state.model, state.license, state.detail, state.timings],
        [true, 'Pretend Voice', 'MIT', line, false],
      );
      assert.deepEqual(state.voices, [
        { id: 'robin', name: 'robin', language: '' },
        { id: 'wren', name: 'Wren', language: 'en-GB' },
      ]);
      assert.match(state.revision, /^command:[0-9a-f]{12}$/);
      kit.useSpeaker('--kinds image');
      assert.match((await command.state()).reason, /it did not name the kind "speech"/);
      kit.useSpeaker('--mute');
      assert.match((await command.state()).reason, /It printed: nothing$/);
    });

    it('speaks into the folder, in whatever sound format, and hands on its own word times', async () => {
      kit.useSpeaker('--format mp3 --timed --credit');
      const heard = [];
      const onProgress = (/** @type {number} */ f, /** @type {string} */ m) => heard.push(m);
      const spoken = await command.speak({ ...SAID, voice: 'wren' }, context({ onProgress }));
      assert.deepEqual(readdirSync(dir).sort(), ['result.mp3', 'said.wav']);
      assert.ok(Math.abs(seconds(spoken.file) - 1.8) < 0.1);
      assert.deepEqual(heard, ['clearing its throat', 'saying it as wren']);
      assert.equal(spoken.words.length, 6);
      assert.deepEqual(
        [spoken.model, spoken.license, spoken.note],
        ['Pretend Voice 2', 'CC0', 'made by a pretend program'],
      );
      kit.useSpeaker();
      assert.equal((await command.speak(SAID, context())).words, null);
    });

    it('says why it failed, in the program’s own last words', async () => {
      kit.useSpeaker('--fail');
      await assert.rejects(command.speak(SAID, context()), {
        status: 502,
        message:
          'SPEECH_COMMAND failed (exit code 3): Traceback (most recent call last): | RuntimeError: no such voice file',
      });
      kit.useSpeaker('--nothing');
      await assert.rejects(command.speak(SAID, context()), {
        message: 'SPEECH_COMMAND exited without a sound file at "output" plus an extension',
      });
      kit.useSpeaker('--wrong');
      await assert.rejects(command.speak(SAID, context()), {
        message: 'SPEECH_COMMAND did not answer with a sound file',
      });
      rmSync(dir, { recursive: true, force: true });
    });
  });
});
