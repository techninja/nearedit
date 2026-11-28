/**
 * The built-in voice for real: the Kokoro model, run by the Python this
 * machine has for it. Skipped — plainly — where the model is not installed
 * (`npm run install-speech`) or the Python side is not ready (set
 * `SPEECH_PYTHON`); the check that decides is the engine's own. What
 * nobody here can hear is measured instead: the sound file, its level, the
 * words and their times, and — when a transcriber is set up — what a
 * recogniser makes of it.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { makeGenerated } from '../../src/api/generate/index.js';
import { getSettings } from '../../src/api/intelligence/settings.js';
import { defaultDeps } from '../../src/api/intelligence/steps/types.js';
import { resolveTranscriber } from '../../src/api/intelligence/transcription/index.js';
import { commonWords, kokoro, kokoroFiles } from '../../src/api/speech/index.js';
import { estimateSpeech } from '../../src/utils/generate/speech.js';
import * as kit from './kit.js';

// Asked before the sandbox moves the data folder: what this machine really has.
const files = kokoroFiles();
const transcription = { ...process.env };
const state = await kokoro.state();
const skip = state.available ? false : `the built-in voice is not ready here: ${state.reason}`;
const TEXT =
  'Every edit starts with a cut. You watch the footage, and you find the moment that matters.';
const plain = (/** @type {string} */ word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** @param {string} file @returns {{ rate: number, channels: number, peak: number, mean: number, lufs: number }} */
function measured(file) {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', '-'], {
    maxBuffer: 1 << 28,
  });
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  let [peak, sum] = [0, 0];
  for (const value of pcm) {
    peak = Math.max(peak, Math.abs(value));
    sum += value;
  }
  const probe = ['-v', 'error', '-show_entries', 'stream=sample_rate,channels', '-of', 'csv=p=0'];
  const [rate, channels] = execFileSync('ffprobe', [...probe, file], { encoding: 'utf8' })
    .trim()
    .split(',')
    .map(Number);
  const meter = ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'];
  const said = spawnSync('ffmpeg', meter, { encoding: 'utf8' }).stderr;
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(said.slice(said.lastIndexOf('Summary')))?.[1]);
  return { rate, channels, peak: peak / 32768, mean: sum / pcm.length / 32768, lufs };
}

describe('the built-in voice, for real', { skip }, () => {
  let box;
  const speak = async (/** @type {object} */ generate, /** @type {any[]} */ heard = []) => {
    const planned = await kit.plan(box, { kind: 'speech', voice: 'af_heart', ...generate });
    const made = await makeGenerated({ ...planned, onProgress: (_f, m) => void heard.push(m) });
    return { made, sidecar: kit.sidecarOf(made.file) };
  };
  before(() => {
    box = kit.speechSandbox('speech-real');
    Object.assign(process.env, {
      ...{ SPEECH_PROVIDER: 'kokoro', SPEECH_PYTHON: files.python },
      ...{ SPEECH_MODEL: files.model, SPEECH_VOICES: files.voices },
    });
  });
  after(() => {
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('is ready: the model loads, times its phonemes, and has its English voices', () => {
    assert.deepEqual([state.model, state.license, state.timings], ['Kokoro', 'Apache 2.0', true]);
    assert.match(state.revision, /^kokoro-[0-9a-f]{12}\/\d+\.\d+\.\d+\/w\d+$/);
    const ids = state.voices.map((voice) => voice.id);
    assert.equal(ids[0], 'af_heart', 'the best-graded voice first');
    assert.ok(ids.filter((id) => /^[ab][fm]_/.test(id)).length >= 20, `${ids.length} voices`);
    assert.ok(
      ids.every((id) => !/^[jz]/.test(id)),
      'no voice the worker cannot write phonemes for',
    );
  });

  it('says a text: a sound file at a sensible level, as long as the text takes', async () => {
    const { made } = await speak({ text: TEXT });
    assert.deepEqual(
      [made.kind, made.backend, made.standIn, made.model, made.license],
      ['speech', 'kokoro', false, 'Kokoro — af_heart', 'Apache 2.0'],
    );
    const guess = estimateSpeech(TEXT);
    assert.ok(made.duration > guess * 0.7 && made.duration < guess * 1.4, `${made.duration} s`);
    const sound = measured(made.file);
    assert.deepEqual([sound.rate, sound.channels], [24000, 1]);
    assert.ok(sound.peak > 0.2 && sound.peak < 0.95, `peak ${sound.peak}: heard, and not clipped`);
    assert.ok(Math.abs(sound.mean) < 0.002, `no offset from zero (${sound.mean})`);
    assert.ok(sound.lufs > -25.5 && sound.lufs < -20.5, `${sound.lufs} LUFS`);
  });

  it('knows when every typed word is heard — also where words run together or are read out', async () => {
    const text = 'One of the three reels cost $5 in 1998 — “a bargain,” Dr. Smith said.';
    const { made, sidecar } = await speak({ text });
    assert.deepEqual(
      sidecar.transcript.map((one) => one.word),
      text.split(' '),
      'the words as typed, marks and all',
    );
    assert.deepEqual([sidecar.transcriptProvider, sidecar.language], ['kokoro', 'en']);
    for (const [i, word] of sidecar.transcript.entries()) {
      assert.ok(word.end >= word.start && word.end <= made.duration + 0.01, JSON.stringify(word));
      if (i) assert.ok(word.start >= sidecar.transcript[i - 1].start, `in order at ${word.word}`);
    }
    const at = (/** @type {string} */ word) => sidecar.transcript.find((one) => one.word === word);
    assert.ok(at('of').end - at('of').start >= 0.03 && at('the').start >= at('of').end - 0.001);
    assert.ok(at('1998').end - at('1998').start > 0.6, 'a year takes its time');
    assert.ok(at('$5').end - at('$5').start > 0.25);
    assert.ok(at('—').end - at('—').start < 0.3, 'a dash is a pause, not a word');
    assert.equal(sidecar.segments.length, 1);
    assert.equal(sidecar.source.title, 'AI-generated voice');
  });

  it('is faster at a higher speed, speaks French with a French voice, and never the same text twice', async () => {
    const usual = await speak({ text: 'Every edit starts with a cut.' });
    const fast = await speak({ text: 'Every edit starts with a cut.', speed: 1.5 });
    assert.ok(fast.made.duration < usual.made.duration * 0.85, `${fast.made.duration} s`);
    const french = await speak({
      text: 'Chaque montage commence par une coupe.',
      voice: 'ff_siwis',
    });
    assert.deepEqual([french.sidecar.language, french.sidecar.transcript.length], ['fr', 6]);
    assert.equal((await speak({ text: 'Every edit starts with a cut.' })).made.cached, true);
  });

  it('says a long text in passages, with a pause between them and the words in one clock', async () => {
    const long = Array.from({ length: 5 }, () => TEXT).join(' ');
    const heard = [];
    const { made, sidecar } = await speak({ text: long }, heard);
    assert.deepEqual(heard.slice(-2), ['Spoke 1 of 2 passages', 'Spoke 2 of 2 passages']);
    assert.equal(sidecar.transcript.length, long.split(' ').length);
    assert.ok(sidecar.transcript.at(-1).end > made.duration - 1.5, 'the last word is at the end');
    assert.ok(sidecar.transcript.every((word, i, all) => !i || word.start >= all[i - 1].start));
    assert.equal(sidecar.segments.length, 10);
  });

  it('is understood by the transcriber, word for word and at the same times', async (t) => {
    // The transcriber of the environment the tests were started in, not of the sandbox.
    const kept = { ...process.env };
    for (const name of ['TRANSCRIBE_PROVIDER', 'TRANSCRIBE_URL'])
      if (transcription[name] === undefined) delete process.env[name];
      else process.env[name] = transcription[name];
    try {
      const resolved = await resolveTranscriber(getSettings(), defaultDeps);
      if (!resolved.provider) return t.skip(`no transcriber is set up here (${resolved.detail})`);
      const { made, sidecar } = await speak({ text: TEXT, voice: 'bm_george' });
      const listened = await resolved.provider.transcribe(made.file, { language: 'en' });
      const typed = sidecar.transcript.map((one) => plain(one.word));
      const pairs = commonWords(
        typed,
        listened.words.map((one) => plain(one.word)),
      );
      assert.ok(
        pairs.length >= typed.length * 0.9,
        `${pairs.length} of ${typed.length} words heard`,
      );
      const late = pairs.map(([i, j]) =>
        Math.abs(sidecar.transcript[i].start - listened.words[j].start),
      );
      const mean = late.reduce((sum, one) => sum + one, 0) / late.length;
      assert.ok(
        mean < 0.15 && Math.max(...late) < 0.6,
        `mean ${mean} s, worst ${Math.max(...late)} s`,
      );
    } finally {
      Object.assign(process.env, kept);
    }
  });
});
