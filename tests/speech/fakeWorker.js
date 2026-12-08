/**
 * What stands in for the Python that runs `workers/speech.py`, for the
 * tests: the tests copy this file into their sandbox as an executable and
 * name it as `SPEECH_PYTHON`. It is given the worker's command line —
 * `speech.py --model … --voices … --check`, or `… --voice … --text … --out …`
 * — and answers as the worker does, with a tone where the worker has a
 * voice. `FAKE_SPEECH` makes it fail the way the worker fails.
 * @module tests/speech/fakeWorker
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(3);
const value = (/** @type {string} */ name) => args[args.indexOf(name) + 1] || '';
const say = (/** @type {object} */ line) => void process.stdout.write(`${JSON.stringify(line)}\n`);
const fail = (/** @type {number} */ code, /** @type {string} */ message) => {
  process.stderr.write(`Some library logging first\nspeech: ${message}\n`);
  process.exit(code);
};
const mood = process.env.FAKE_SPEECH || '';
const VOICES = ['af_bella', 'af_heart', 'bm_george', 'ff_siwis', 'jf_alpha'];

if (mood === 'missing') fail(3, 'missing module kokoro_onnx (No module named kokoro_onnx)');
for (const [what, name] of [
  ['model', '--model'],
  ['voices file', '--voices'],
])
  if (!existsSync(value(name))) fail(4, `no ${what} at ${value(name)} (No such file)`);
if (mood === 'broken' || readFileSync(value('--model'), 'utf8').startsWith('garbage'))
  fail(
    5,
    `the model at ${value('--model')} does not load with the voices: Protobuf parsing failed`,
  );

if (args.includes('--check')) {
  say({
    ...{ python: '3.12.0', kokoro_onnx: '9.9.9', onnxruntime: '1.0.0', numpy: '2.0.0' },
    ...{ model: value('--model'), timings: mood !== 'untimed', sample_rate: 24000 },
    voices: VOICES.filter((name) => name[0] !== 'j'),
  });
  process.exit(0);
}

const voice = value('--voice');
if (!VOICES.includes(voice)) fail(6, `no voice called ${voice} in ${value('--voices')}`);
const words = readFileSync(value('--text'), 'utf8').split(/\s+/).filter(Boolean);
if (!words.length) fail(7, 'the text has nothing that can be said');
const each = 0.25 / Number(value('--speed'));
say({ progress: 0.05, message: `Speaking as ${voice}` });
if (mood === 'slow') await new Promise((resolve) => setTimeout(resolve, 60_000));
const duration = words.length * each + 0.3;
const tone = ['-f', 'lavfi', '-i', `sine=frequency=180:sample_rate=24000:duration=${duration}`];
execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...tone, '-ac', '1', value('--out')]);
say({ progress: 0.95, message: 'Spoke 1 of 1 passages' });
const timed = words.map((word, i) => ({
  ...{ word, start: 0.1 + i * each, end: 0.1 + i * each + each * 0.8 },
}));
say({
  ...{ done: true, duration, sample_rate: 24000, language: voice[0] === 'f' ? 'fr' : 'en' },
  ...{ words: mood === 'untimed' ? [] : timed, phonemes: words.length * 5, load: 0.1, synth: 0.1 },
});
