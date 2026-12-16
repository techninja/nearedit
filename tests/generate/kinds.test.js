/**
 * Room for a third kind. Narration (docs/app-spec/SPEECH.md) is built
 * after this: a kind whose input is a text and a voice, whose output is a
 * sound file with word timings, and whose length is a result rather than a
 * wish. Here a pretend engine is plugged in the way a real one will be —
 * one entry in `MAKERS`, one `Backend` — and goes through the same
 * planning, making, keeping and attaching as a picture does.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  attachTake,
  createEdl,
  generateState,
  insertGenerated,
  newClipIds,
} from '../../src/utils/edl/index.js';
import { readPreset } from '../../src/utils/generate/index.js';
import { MAKERS, makeGenerated } from '../../src/api/generate/index.js';
import * as kit from './kit.js';

const SAID = { kind: 'speech', text: 'Every edit starts with a cut.', voice: 'af_heart' };

/** A sound of some length: what a speech engine, or its stand-in, writes. */
function tone(file, seconds, silent = false) {
  const source = silent ? 'anullsrc=r=24000:cl=mono' : 'sine=frequency=220:sample_rate=24000';
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    source,
    '-t',
    String(seconds),
    file,
  ]);
}

/** @type {(id: string, seconds: number, silent: boolean) => import('../../src/api/generate/backends/types.js').Backend} */
const engine = (id, seconds, silent) => ({
  ...{ id, name: 'Pretend voice', setting: '' },
  available: async () => ({ available: true, reason: '', detail: '', makes: ['speech'] }),
  async run(request, { dir, onProgress }) {
    const { text, voice } = request.description;
    onProgress(0.5, `Saying ${text.split(' ').length} words as ${voice}`);
    const file = join(dir, 'said.wav');
    tone(file, seconds, silent);
    const words = text.split(' ').map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.3 }));
    return silent
      ? { file }
      : { file, model: `Pretend — ${voice}`, sidecar: { transcript: words } };
  },
});
const loaded = (/** @type {string} */ revision) => ({
  preset: readPreset({ id: 'voice', name: 'Pretend voice', kind: 'image', backend: 'command' })
    .preset,
  ...{
    workflow: null,
    revision,
    origin: /** @type {const} */ ('builtin'),
    folder: '',
    problems: [],
  },
});

describe('a further kind of generated clip', () => {
  let box;
  before(() => {
    box = kit.generateSandbox('generate-kinds');
    MAKERS.speech = {
      choose: async () => ({ loaded: loaded('pretend-1'), backend: engine('pretend', 6.4, false) }),
      standin: () => ({ loaded: loaded('silence-1'), backend: engine('standin', 3, true) }),
    };
  });
  after(() => {
    delete MAKERS.speech;
    assert.deepEqual(kit.debris(box.project), []);
    box.cleanup();
  });

  it('is refused in plain words while nothing makes it', async () => {
    const maker = MAKERS.speech;
    delete MAKERS.speech;
    await assert.rejects(kit.plan(box, SAID), (err) => {
      assert.equal(err.status, 422);
      assert.deepEqual(err.fields, {
        'generate.kind': 'Nothing in this NearEdit makes speech yet',
      });
      return true;
    });
    MAKERS.speech = maker;
    await assert.rejects(kit.plan(box, { kind: 'speech', text: ' ' }), { status: 422 });
  });

  it('is planned without a size, made as sound, measured, and kept with its words', async () => {
    const planned = await kit.plan(box, SAID, { width: 1920, height: 1080, seconds: 3 });
    assert.equal(planned.request.basis, 'pretend|pretend-1|0x0|0f@0|');
    const tall = await kit.plan(box, SAID, { width: 1080, height: 1920, seconds: 9 });
    assert.equal(
      tall.request.key,
      planned.request.key,
      'the shape of the timeline is nothing to sound',
    );
    const heard = [];
    const made = await makeGenerated({
      ...planned,
      onProgress: (_f, message) => void heard.push(message),
    });
    assert.deepEqual(heard, ['Saying 6 words as af_heart']);
    assert.equal(made.file, join(box.made, `${made.key}.wav`));
    const { file: _f, key: _k, ...rest } = made;
    assert.deepEqual(rest, {
      ...{ kind: 'speech', width: 0, height: 0, duration: 6.4, seed: 0, backend: 'pretend' },
      ...{ preset: 'voice', cached: false, standIn: false, basis: 'pretend|pretend-1|0x0|0f@0|' },
      ...{ model: 'Pretend — af_heart', license: '', note: '', clipId: '' },
    });
    const sidecar = JSON.parse(readFileSync(`${made.file}.nearedit.json`, 'utf8'));
    assert.deepEqual(sidecar.transcript[1], { word: 'edit', start: 0.4, end: 0.7 });
    assert.deepEqual(sidecar.source, {
      ...{ title: 'AI-generated voice', creator: 'Pretend — af_heart', provider: 'generated' },
    });
    assert.equal((await makeGenerated(await kit.plan(box, SAID))).cached, true);
  });

  it('stands in as sound of a guessed length; the clip then takes the length of its take', async () => {
    const silence = await makeGenerated(await kit.plan(box, SAID, { standin: true }));
    assert.deepEqual(
      [silence.standIn, silence.duration, silence.file.endsWith('.wav'), silence.model],
      [true, 3, true, ''],
    );
    const before = createEdl();
    const placed = insertGenerated(before, SAID, {
      time: 0,
      duration: silence.duration,
      take: silence,
    });
    const [id] = newClipIds(before, placed);
    const clipOf = (/** @type {any} */ edl) =>
      edl.tracks.flatMap((track) => track.clips).find((clip) => clip.clipId === id);
    assert.deepEqual([clipOf(placed).timelineEnd, generateState(clipOf(placed))], [3, 'standin']);
    assert.equal(placed.tracks.find((track) => track.clips.length).type, 'audio');
    const spoken = await makeGenerated(await kit.plan(box, SAID));
    const said = attachTake(placed, spoken);
    const clip = clipOf(said);
    assert.deepEqual([clip.timelineEnd, clip.sourceOut, generateState(clip)], [6.4, 6.4, 'ready']);
    assert.deepEqual([clip.sourceFile, clip.credit.title], [spoken.file, 'AI-generated voice']);
  });
});
