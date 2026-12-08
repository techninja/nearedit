/**
 * The speech routes, and narration through `POST /generate`, through
 * mounted routers: the status and what it says is missing, the voices, a
 * sample that is made once and kept, a request that becomes a `generate`
 * job with the engine's progress and a take with its words — and
 * everything that is refused before a job exists.
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { generateRouter } from '../../src/api/generate.js';
import { jobsRouter } from '../../src/api/jobs.js';
import { mediaRouter } from '../../src/api/media.js';
import { speechRouter } from '../../src/api/speech.js';
import * as kit from './kit.js';

const SAID = { kind: 'speech', text: 'Every edit starts with a cut.', voice: 'af_heart' };

describe('speech routes', () => {
  let box;
  let api;
  const get = (path) => kit.call(api.url, 'GET', `/api/${path}`);
  const post = (path, body) => kit.call(api.url, 'POST', `/api/${path}`, body);
  const sample = async (body) => {
    const answer = await fetch(`${api.url}/api/speech/sample`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const type = answer.headers.get('content-type') || '';
    const bytes = Buffer.from(await answer.arrayBuffer());
    return { status: answer.status, type, bytes, headers: answer.headers };
  };
  const finished = (id) =>
    kit.until(async () => {
      const { body } = await get(`jobs/${id}`);
      return ['complete', 'error', 'cancelled'].includes(body.status) && body;
    }, 20_000);
  const samples = () => {
    const folder = join(box.data, 'speech', 'samples');
    return existsSync(folder) ? readdirSync(folder) : [];
  };

  before(async () => {
    box = kit.speechSandbox('speech-routes');
    api = await kit.serve(speechRouter, generateRouter, jobsRouter, mediaRouter);
  });
  afterEach(() => box.reset());
  after(async () => {
    await api.close();
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('GET /speech/status says what is missing, and how to get it', async () => {
    process.env.SPEECH_PROVIDER = 'auto';
    const { status, body } = await kit.withoutPrograms(box, () => get('speech/status?fresh'));
    assert.equal(status, 200);
    assert.deepEqual(
      [body.available, body.engine, body.provider, body.voice],
      [false, '', 'auto', ''],
    );
    assert.match(
      body.reason,
      /^No speech engine is ready\. No model at .*: npm run install-speech$/,
    );
    assert.deepEqual(
      body.engines.map((one) => [one.id, one.setting, one.available]),
      [
        ['kokoro', 'SPEECH_PYTHON', false],
        ['openai', 'SPEECH_URL', false],
        ['system', '', false],
        ['command', 'SPEECH_COMMAND', false],
      ],
    );
    assert.ok(body.engines.every((one) => one.available || one.reason));
    process.env.SPEECH_PROVIDER = 'none';
    assert.equal(
      (await get('speech/status')).body.reason,
      'Speech is switched off (SPEECH_PROVIDER=none)',
    );
    process.env.SPEECH_PROVIDER = 'festival';
    assert.match(
      (await get('speech/status')).body.reason,
      /^There is no speech engine called “festival”/,
    );
  });

  it('GET /speech/status names the engine in use, its model and the voice a clip gets', async () => {
    kit.useWorker(box);
    const { body } = await get('speech/status');
    assert.deepEqual(
      [
        body.available,
        body.engine,
        body.reason,
        body.model,
        body.license,
        body.timings,
        body.voice,
      ],
      [true, 'kokoro', '', 'Kokoro', 'Apache 2.0', true, 'af_heart'],
    );
    assert.deepEqual([body.engines[0].voices, body.engines[0].timings], [4, true]);
    // Left alone, the first engine that is ready speaks: the built-in one before a program.
    process.env.SPEECH_PROVIDER = 'auto';
    process.env.SPEECH_COMMAND = `"${process.execPath}" "${kit.SPEAKER}"`;
    assert.equal((await get('speech/status?fresh')).body.engine, 'kokoro');
    process.env.FAKE_SPEECH = 'missing';
    const fallen = (await kit.withoutPrograms(box, () => get('speech/status?fresh'))).body;
    assert.deepEqual(
      [fallen.engine, fallen.model, fallen.voice],
      ['command', 'Pretend Voice', 'robin'],
    );
  });

  it('GET /speech/voices lists the voices of the engine in use, or says why there are none', async () => {
    const none = await get('speech/voices');
    assert.equal(none.status, 200);
    assert.deepEqual(
      [none.body.available, none.body.voices, /npm run install-speech$/.test(none.body.reason)],
      [false, [], true],
    );
    kit.useWorker(box);
    const { body } = await get('speech/voices');
    assert.deepEqual(
      [body.available, body.engine, body.default, body.reason],
      [true, 'kokoro', 'af_heart', ''],
    );
    assert.deepEqual(body.voices[0], {
      ...{ id: 'af_heart', name: 'Heart', language: 'en-US', gender: 'female', grade: 'A' },
    });
    assert.equal(body.voices.length, 4);
    process.env.SPEECH_COMMAND = `"${process.execPath}" "${kit.SPEAKER}"`;
    const own = (await get('speech/voices?engine=command')).body;
    assert.deepEqual([own.engine, own.voices.map((one) => one.id)], ['command', ['robin', 'wren']]);
    assert.equal((await get('speech/voices?engine=festival')).status, 422);
  });

  it('POST /speech/sample answers with the sound of a voice, made once and kept', async () => {
    kit.useWorker(box);
    const first = await sample({ voice: 'bm_george' });
    assert.deepEqual([first.status, first.type], [200, 'audio/wav']);
    assert.equal(first.bytes.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.deepEqual(
      [first.headers.get('x-speech-engine'), first.headers.get('x-speech-cached')],
      ['kokoro', '0'],
    );
    const again = await sample({ voice: 'bm_george' });
    assert.deepEqual(
      [again.headers.get('x-speech-cached'), again.bytes.equals(first.bytes)],
      ['1', true],
    );
    // Asked twice at once, it is made once.
    const both = await Promise.all([sample({ voice: 'ff_siwis' }), sample({ voice: 'ff_siwis' })]);
    assert.ok(both[0].bytes.equals(both[1].bytes));
    assert.ok(
      both[0].bytes.length < first.bytes.length,
      'a French voice says a shorter French line',
    );
    assert.equal((await sample({})).status, 200, 'no voice named: the default one');
    assert.deepEqual(
      samples()
        .map((name) => name.replace(/-[0-9a-f]{16}\.wav$/, ''))
        .sort(),
      ['kokoro-af_heart', 'kokoro-bm_george', 'kokoro-ff_siwis'],
    );
    // Another model is another sample.
    kit.useWorker(box, { model: 'a newer model' });
    assert.equal((await sample({ voice: 'bm_george' })).headers.get('x-speech-cached'), '0');
  });

  it('POST /speech/sample refuses what it cannot do, in JSON', async () => {
    const refused = async (/** @type {any} */ body) => {
      const answer = await sample(body);
      return [answer.status, JSON.parse(answer.bytes.toString('utf8'))];
    };
    const [status, body] = await refused({ voice: 'af_heart' });
    assert.deepEqual([status, /npm run install-speech$/.test(body.error)], [503, true]);
    kit.useWorker(box);
    assert.deepEqual(await refused({ voice: 'zz_nobody' }), [
      422,
      {
        error: '“zz_nobody” is not a voice of Kokoro (built in)',
        fields: {
          'generate.voice': 'One of its 4 voices: af_heart, af_bella, bm_george, ff_siwis…',
        },
      },
    ]);
    assert.equal((await refused({ voice: 7 }))[0], 422);
    assert.deepEqual((await refused({ voice: 'af_heart', speed: 9 }))[1].fields, {
      speed: 'A number from 0.5 to 2',
    });
    assert.equal((await refused({ engine: 'festival' }))[0], 422);
    process.env.FAKE_SPEECH = 'broken';
    assert.equal((await refused({ voice: 'af_bella' }))[0], 503);
    assert.deepEqual(
      samples().filter((name) => name.startsWith('.work-')),
      [],
      'a sample that failed leaves nothing',
    );
  });

  it('POST /generate makes narration through the job, and the take has its words', async () => {
    kit.useWorker(box);
    const card = await post('generate/standin', { projectId: 'p1', generate: SAID, clipId: 'c1' });
    assert.deepEqual(
      [card.status, card.body.standIn, card.body.kind, card.body.backend, card.body.clipId],
      [200, true, 'speech', 'standin', 'c1'],
    );
    const started = await post('generate', { projectId: 'p1', generate: SAID, clipId: 'c1' });
    assert.equal(started.status, 202);
    assert.deepEqual([started.body.preset, started.body.backend], ['kokoro', 'kokoro']);
    const job = await finished(started.body.jobId);
    assert.deepEqual([job.status, job.type, job.progress], ['complete', 'generate', 100]);
    assert.equal(job.label, 'Generate speech: Every edit starts with a cut.');
    const made = job.result;
    assert.deepEqual(
      [made.key, made.kind, made.backend, made.standIn, made.cached, made.clipId, made.model],
      [started.body.key, 'speech', 'kokoro', false, false, 'c1', 'Kokoro — af_heart'],
    );
    assert.ok(Math.abs(made.duration - 1.8) < 0.05);
    // The take is ordinary media: its sound and its transcript are served.
    const served = await fetch(`${api.url}/api/media/file?path=${encodeURIComponent(made.file)}`);
    assert.deepEqual([served.status, served.headers.get('content-type')], [200, 'audio/wav']);
    await served.arrayBuffer();
    const sidecar = (await get(`sidecar?path=${encodeURIComponent(made.file)}`)).body;
    assert.deepEqual(
      sidecar.transcript.map((one) => one.word),
      SAID.text.split(' '),
    );
    assert.equal(sidecar.transcriptProvider, 'kokoro');
    const meta = (await get(`generate/meta?projectId=p1&key=${made.key}`)).body;
    assert.deepEqual(
      [meta.request.text, meta.request.voice, meta.request.speed, meta.backend],
      [SAID.text, 'af_heart', 1, 'kokoro'],
    );
    const again = await finished(
      (await post('generate', { projectId: 'p1', generate: SAID })).body.jobId,
    );
    assert.equal(again.result.cached, true, 'the same description never runs twice');
  });

  it('POST /generate refuses narration before a job exists, with the reason', async () => {
    const ask = (/** @type {any} */ generate) => post('generate', { projectId: 'p1', generate });
    const none = await ask(SAID);
    assert.deepEqual([none.status, /npm run install-speech$/.test(none.body.error)], [503, true]);
    kit.useWorker(box);
    const empty = await ask({ ...SAID, text: '' });
    assert.deepEqual(
      [empty.status, empty.body.fields],
      [422, { 'generate.text': 'Say what to make' }],
    );
    const voice = await ask({ ...SAID, voice: 'zz_nobody' });
    assert.deepEqual([voice.status, Object.keys(voice.body.fields)], [422, ['generate.voice']]);
    assert.equal((await ask({ ...SAID, engine: 'festival' })).status, 422);
    assert.equal((await post('generate', { generate: SAID })).status, 400);
    assert.equal((await post('generate', { projectId: 'nope', generate: SAID })).status, 404);
    // A job that fails says why, and leaves nothing.
    process.env.FAKE_SPEECH = 'broken';
    const failing = await ask({ ...SAID, text: 'This one breaks.' });
    assert.equal(failing.status, 202, 'the engine was ready when it was asked');
    const job = await finished(failing.body.jobId);
    assert.equal(job.status, 'error');
    assert.match(job.error, /^Python says: the model at .* does not load/);
  });
});
