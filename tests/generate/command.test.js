/**
 * A generator of the user's own (`GENERATE_COMMAND`) against a pretend
 * program that speaks the protocol: what it says it is, a picture and a
 * clip, its progress, its credit — and every way it can let one down:
 * silence, a failure, no file, a file that is no picture, a program that
 * is not there, a cancelled job.
 */
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { generateStatus, makeGenerated } from '../../src/api/generate/index.js';
import { probeCommand } from '../../src/api/generate/backends/command.js';
import { jsonLine, runCommand } from '../../src/api/generate/backends/commandProcess.js';
import * as kit from './kit.js';

const FOREST = {
  kind: 'image',
  prompt: 'a foggy pine forest at dawn',
  negative: 'people',
  seed: 7,
};

describe('a generator of one’s own', () => {
  let box;
  let seed = 300;
  const fresh = (more = {}) => ({ ...FOREST, seed: seed++, ...more });
  const make = async (generate, more = {}, hooks = {}) =>
    makeGenerated({ ...(await kit.plan(box, generate, more)), ...hooks });
  const listing = () => (existsSync(box.made) ? readdirSync(box.made) : []);
  const status = () => generateStatus({ fresh: true });

  before(() => {
    box = kit.generateSandbox('generate-command');
  });
  afterEach(() => box.reset());
  after(() => {
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('is asked what it is, and offered as a preset for each kind it makes', async () => {
    const line = kit.useProgram('--kinds image,video');
    const found = await status();
    const backend = found.backends.find((one) => one.id === 'command');
    assert.deepEqual(
      [backend.available, backend.makes, backend.detail, backend.setting],
      [true, ['image', 'video'], line, 'GENERATE_COMMAND'],
    );
    const presets = found.presets.filter((one) => one.backend === 'command');
    assert.deepEqual(
      presets.map((one) => [one.id, one.kind, one.model, one.license, one.available]),
      [
        ['command', 'image', 'Pretend Diffusion', 'MIT', true],
        ['command-video', 'video', 'Pretend Diffusion', 'MIT', true],
      ],
    );
    assert.match(presets[0].revision, /^command:[0-9a-f]{12}$/);
    assert.deepEqual(found.defaults, { image: 'command', video: 'command-video' });
    kit.useProgram();
    assert.deepEqual((await status()).defaults, { image: 'command', video: '' });
  });

  it('is unavailable with a reason when it is not set, not there, or does not speak the protocol', async () => {
    const unset = (await status()).backends.find((one) => one.id === 'command');
    assert.deepEqual(
      [unset.available, unset.reason.startsWith('Set GENERATE_COMMAND')],
      [false, true],
    );
    process.env.GENERATE_COMMAND = '/no/such/program --fast';
    const gone = (await status()).backends.find((one) => one.id === 'command');
    assert.match(gone.reason, /^GENERATE_COMMAND cannot be started \(\/no\/such\/program\)/);
    const mute = await probeCommand(kit.useProgram('--mute'));
    assert.match(mute.reason, /does not speak the protocol.*It printed: nothing$/);
    const slow = await probeCommand(`"${process.execPath}" -e "setTimeout(() => {}, 5000)"`, 150);
    assert.match(slow.reason, /^GENERATE_COMMAND did not finish in 0\.15 s/);
    await assert.rejects(kit.plan(box, fresh()), { status: 503 });
  });

  it('gets the request as JSON and writes the picture; its lines are the progress', async () => {
    kit.useProgram('--credit');
    const heard = [];
    const hooks = {
      onProgress: (/** @type {number} */ f, /** @type {string} */ m) => void heard.push([f, m]),
    };
    const generate = fresh({ settings: { steps: 9 } });
    const made = await make(generate, { width: 1920, height: 1080, clipId: 'c1' }, hooks);
    assert.deepEqual(kit.probeFile(made.file), {
      width: 1920,
      height: 1080,
      frames: 1,
      duration: 0,
    });
    assert.deepEqual(
      [made.backend, made.preset, made.model, made.license, made.note, made.clipId],
      ['command', 'command', 'Pretend Diffusion XL', 'CC0', 'made by a pretend program', 'c1'],
    );
    assert.match(made.basis, /^command\|command:[0-9a-f]{12}\|1920x1080\|0f@0\|$/);
    assert.deepEqual(heard, [
      [NaN, 'warming up'],
      ...[1, 2, 3].map((step) => [step / 4, `step ${step} of 4`]),
      [0.99, 'step 4 of 4'],
    ]);
    assert.equal((await make(generate, { width: 1920, height: 1080 })).cached, true);
    const other = await make(
      { ...generate, seed: generate.seed + 1000 },
      { width: 1920, height: 1080 },
    );
    assert.notDeepEqual(kit.firstPixel(other.file), kit.firstPixel(made.file));
  });

  it('makes a clip of the frames and the rate that were asked for', async () => {
    kit.useProgram('--kinds image,video');
    const made = await make(
      { kind: 'video', prompt: 'a fox', seed: 1 },
      { width: 640, height: 360, fps: 25, seconds: 1.2 },
    );
    assert.deepEqual(kit.probeFile(made.file), {
      width: 640,
      height: 360,
      frames: 30,
      duration: 1.2,
    });
    assert.deepEqual(
      [made.kind, made.preset, made.duration, made.model],
      ['video', 'command-video', 1.2, 'Pretend Diffusion'],
    );
    assert.match(made.basis, /\|640x360\|30f@25\|$/);
  });

  it('fails with the program’s last words, and leaves nothing', async () => {
    const had = listing();
    kit.useProgram('--fail');
    await assert.rejects(make(fresh()), {
      status: 502,
      message:
        'GENERATE_COMMAND failed (exit code 3): Traceback (most recent call last): | ' +
        'RuntimeError: model file not found',
    });
    kit.useProgram('--nothing');
    await assert.rejects(make(fresh()), {
      status: 502,
      message: 'GENERATE_COMMAND exited without a file at "output" plus an extension',
    });
    kit.useProgram('--wrong');
    await assert.rejects(make(fresh()), {
      status: 502,
      message: 'The generated file did not come out whole',
    });
    assert.deepEqual(listing(), had);
  });

  it('is stopped when the job is cancelled, and leaves nothing', async () => {
    kit.useProgram('--delay 3000');
    const had = listing();
    const stop = new AbortController();
    const heard = [];
    const running = make(
      fresh(),
      {},
      {
        signal: stop.signal,
        onProgress: (/** @type {number} */ _f, /** @type {string} */ message) =>
          void heard.push(message),
      },
    );
    await kit.until(() => heard.includes('warming up'));
    const started = Date.now();
    stop.abort();
    await assert.rejects(running, { killedBy: 'aborted' });
    assert.ok(Date.now() - started < 1500, 'it did not wait for the program to finish');
    assert.deepEqual(listing(), had);
  });

  it('runs a program without a shell and reads its lines', async () => {
    const node = `"${process.execPath}" -e`;
    const echo = `${node} "process.stdin.on('data', (d) => console.log(String(d) + '; $HOME'))"`;
    assert.deepEqual((await runCommand(echo, { a: 1 })).lines, ['{"a":1}; $HOME']);
    await assert.rejects(runCommand('', {}), { status: 503 });
    assert.deepEqual(jsonLine('{"progress": 0.5}'), { progress: 0.5 });
    assert.deepEqual([jsonLine('50%'), jsonLine('{oops'), jsonLine('[1]')], [null, null, null]);
  });
});
