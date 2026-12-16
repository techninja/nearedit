/**
 * Installing the built-in voice, against a small server that plays the
 * release the files come from: both files are downloaded beside where they
 * belong, checked — their size, their SHA-256, and by loading them with
 * the worker's Python — and only then put in place. Whatever fails,
 * nothing is left half-written. (The real download is run by hand:
 * `npm run install-speech`.)
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { probeKokoro } from '../../src/api/speech/engines/kokoro.js';
import { kokoroFiles } from '../../src/api/speech/engines/kokoroFiles.js';
import { FILES, installSpeech } from '../../src/api/speech/install.js';
import * as kit from './kit.js';

describe('installing the voice', () => {
  let box;
  let server;
  let base = '';
  const served = {
    model: Buffer.from('a model, as far as the pretend worker cares'),
    voices: Buffer.from('voices'),
  };
  const behave = { cut: false, status: 200 };
  let asked = [];
  const folder = () => join(box.data, 'models');
  const listing = () => (existsSync(folder()) ? readdirSync(folder()).sort() : []);
  /** Run the installer against the stand-in release, with the pretend worker as its Python. */
  const install = (more = {}) => {
    const lines = [];
    const worker = kokoroFiles();
    const check = async (/** @type {string} */ model, /** @type {string} */ voices) => {
      const { reason, broken } = await probeKokoro({ ...worker, model, voices, chosen: false });
      return { reason, broken };
    };
    const urls = { model: `${base}/kokoro.onnx`, voices: `${base}/voices.bin` };
    const run = installSpeech({
      dataDir: box.data,
      log: (line) => void lines.push(line),
      check,
      urls,
      ...more,
    });
    return run.then(
      (result) => ({ result, lines, error: '' }),
      (err) => ({ result: null, lines, error: err.message }),
    );
  };

  before(async () => {
    box = kit.speechSandbox('speech-install');
    server = createServer((req, res) => {
      asked.push(req.url);
      const body =
        req.url === '/kokoro.onnx'
          ? served.model
          : req.url === '/voices.bin'
            ? served.voices
            : null;
      if (!body || behave.status !== 200)
        return void res.writeHead(body ? behave.status : 404).end();
      res.writeHead(200, { 'Content-Length': body.length });
      if (!behave.cut) return void res.end(body);
      res.write(body.subarray(0, 5));
      setTimeout(() => res.destroy(), 20);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterEach(() => {
    box.reset();
    Object.assign(behave, { cut: false, status: 200 });
    served.model = Buffer.from('a model, as far as the pretend worker cares');
    asked = [];
    rmSync(folder(), { recursive: true, force: true });
  });
  after(async () => {
    await new Promise((resolve) => server.close(() => resolve(null)));
    box.cleanup();
  });

  it('knows the files of the release by their size and the start of their SHA-256', () => {
    assert.deepEqual(
      [
        FILES.model.file,
        FILES.model.bytes,
        FILES.model.digest,
        FILES.voices.file,
        FILES.voices.bytes,
      ],
      ['kokoro-v1.0.onnx', 325_505_369, 'beb0d1848dee', 'voices-v1.0.bin', 28_214_398],
    );
    assert.ok(
      Object.values(FILES).every((one) =>
        one.url.startsWith('https://github.com/thewh1teagle/kokoro-onnx/'),
      ),
    );
  });

  it('downloads both files, loads them with the worker, and puts them where the engine looks', async () => {
    kit.useWorker(box);
    delete process.env.SPEECH_MODEL;
    delete process.env.SPEECH_VOICES;
    const { result, lines, error } = await install();
    assert.equal(error, '');
    assert.deepEqual(listing(), ['kokoro-v1.0.onnx', 'voices-v1.0.bin']);
    assert.deepEqual(
      [result.ready, result.reason, result.downloaded.length, result.model],
      [true, '', 2, join(folder(), 'kokoro-v1.0.onnx')],
    );
    assert.ok(readFileSync(result.model).equals(served.model));
    assert.equal(lines.at(-1), 'Ready: the model loads and speaks.');
    assert.match(lines[0], /^Downloading the Kokoro model \(82 million parameters, Apache 2\.0\)$/);
    // The engine finds them there by itself.
    assert.deepEqual([kokoroFiles().model, kokoroFiles().voices], [result.model, result.voices]);
    // A second run downloads nothing; --force downloads again.
    asked = [];
    const again = await install();
    assert.deepEqual([again.result.downloaded, asked], [[], []]);
    assert.match(again.lines[0], /^Already installed: /);
    assert.equal((await install({ force: true })).result.downloaded.length, 2);
  });

  it('installs the files and says what the Python side still lacks', async () => {
    kit.useWorker(box);
    process.env.FAKE_SPEECH = 'missing';
    const { result, lines } = await install();
    assert.deepEqual(listing(), ['kokoro-v1.0.onnx', 'voices-v1.0.bin']);
    assert.equal(result.ready, false);
    assert.match(result.reason, /has no kokoro_onnx: .* -m pip install kokoro-onnx$/);
    assert.equal(lines.at(-1), `Not ready yet: ${result.reason}`);
    process.env.SPEECH_PYTHON = join(box.root, 'no-python');
    rmSync(folder(), { recursive: true });
    assert.match((await install()).result.reason, /^No Python at /);
  });

  it('keeps nothing of a download that is not the model', async () => {
    kit.useWorker(box);
    served.model = Buffer.from('garbage that no worker loads');
    const broken = await install();
    assert.match(broken.error, /^What was downloaded does not load: Python says: the model at /);
    assert.deepEqual(listing(), []);
    // A file that is known by its size and its digest is refused when it is another.
    served.model = Buffer.from('a model, as far as the pretend worker cares');
    const digest = createHash('sha256').update(served.model).digest('hex').slice(0, 12);
    const known = (/** @type {object} */ change) => ({
      model: {
        ...FILES.model,
        url: `${base}/kokoro.onnx`,
        bytes: served.model.length,
        digest,
        ...change,
      },
      voices: {
        ...FILES.voices,
        url: `${base}/voices.bin`,
        bytes: served.voices.length,
        digest: '',
      },
    });
    const sized = await install({ urls: {}, files: known({ bytes: 9 }) });
    assert.match(sized.error, /^The download is 43 bytes, not 9: it is not the Kokoro model/);
    const damaged = await install({ urls: {}, files: known({ digest: '0123456789ab' }) });
    assert.match(damaged.error, /^The download of the Kokoro model .* is damaged/);
    assert.deepEqual(listing(), []);
    assert.equal((await install({ urls: {}, files: known({}) })).error, '');
  });

  it('keeps nothing when the server refuses, or the download stops half-way', async () => {
    kit.useWorker(box);
    behave.status = 503;
    const refused = await install();
    assert.equal(
      refused.error,
      `Cannot download the Kokoro model (82 million parameters, Apache 2.0) (${base}/kokoro.onnx): HTTP 503`,
    );
    assert.deepEqual(listing(), []);
    Object.assign(behave, { status: 200, cut: true });
    const cut = await install();
    assert.match(cut.error, /^The download stopped \(.*kokoro\.onnx\): /);
    assert.deepEqual(listing(), []);
    // One file there already, the other failing: the one that was there stays.
    behave.cut = false;
    mkdirSync(folder(), { recursive: true });
    writeFileSync(join(folder(), 'voices-v1.0.bin'), 'voices');
    behave.status = 404;
    assert.match((await install()).error, /HTTP 404$/);
    assert.deepEqual(listing(), ['voices-v1.0.bin']);
  });
});
