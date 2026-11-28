import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { attachTake, updateGenerate } from '#utils/edl/index.js';
import { FOREST, carded, made, placed } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import { generateBadge } from './badge.js';
import { animator, makerFor, presetForNew, presetsOf } from './can.js';
import { changedText, whatChanged } from './changed.js';
import { clipsWaiting, statusOf } from './clipStatus.js';
import { connectedRows, connectedSummary } from './connectedView.js';
import { exportNoteModel } from './exportNote.js';
import { aheadOf } from './queue.js';
import { NO_SPEECH, UNKNOWN } from './state.js';
import { NO_COMFY, VOICES, madeFor, statusAnswer } from './testkit.js';

const kokoro = { id: 'kokoro', name: 'Kokoro (built in)', available: true, reason: '', detail: '' };
const speech = {
  ...{ available: true, engine: 'kokoro', reason: '', voice: 'af_heart', voices: VOICES },
  engines: [
    kokoro,
    { ...kokoro, id: 'system', name: 'The voice of this computer', available: false },
  ],
};
/** @param {boolean} on @param {any} [voice] */
const connected = (on, voice = NO_SPEECH) => ({
  ...{ known: true, checking: false, error: '', ...statusAnswer(on), speech: voice },
});
const [OFF, ON] = [connected(false), connected(true)];
const clipOf = (/** @type {{ edl: any, id: string }} */ at) => findClip(at.edl, at.id).clip;
const job = (/** @type {Record<string, any>} */ over) => ({
  ...{ status: 'running', progress: 0, message: '', jobId: 'j1', ahead: 0, ...over },
});

describe('what can be made', () => {
  it('names the preset a clip would get, or why there is none, in the server’s words', () => {
    assert.deepEqual(makerFor(ON, { kind: 'image' }).preset.id, 'still');
    assert.equal(makerFor(ON, { kind: 'video' }).available, true);
    assert.deepEqual(
      [makerFor(OFF, { kind: 'image' }).available, makerFor(OFF, { kind: 'image' }).reason],
      [false, NO_COMFY],
    );
    assert.match(makerFor(OFF, { kind: 'video' }).reason, /No preset makes a video/);
    assert.match(
      makerFor(ON, { kind: 'image', preset: 'gone' }).reason,
      /“gone” is not on this server/,
    );
    assert.equal(makerFor(UNKNOWN, { kind: 'image' }).available, false);
    assert.equal(makerFor(connected(false, speech), { kind: 'speech' }).available, true);
    assert.equal(makerFor(OFF, { kind: 'speech' }).available, false);
    assert.deepEqual(
      presetsOf(ON, 'video').map((p) => p.id),
      ['t2v', 'i2v'],
    );
    assert.equal(animator(ON).id, 'i2v');
    assert.equal(presetForNew(ON, 'video'), '', 'the server’s first preset needs no picture');
    const startFirst = {
      ...ON,
      presets: [...ON.presets].reverse(),
      defaults: { image: 'still', video: 'i2v' },
    };
    assert.equal(presetForNew(startFirst, 'video'), 't2v', 'not one that begins from a picture');
    assert.equal(presetForNew(startFirst, 'image'), '');
    assert.equal(animator(OFF), null);
  });

  it('lists what is connected, and says when nothing is', () => {
    const rows = connectedRows(OFF);
    assert.deepEqual(
      rows.map((row) => [row.id, row.on]),
      [
        ['comfyui', false],
        ['ollama', false],
        ['speech', false],
      ],
    );
    assert.equal(rows[0].text, NO_COMFY);
    assert.match(connectedSummary(OFF), /Nothing that generates is connected/);
    const on = connectedRows(connected(true, speech));
    assert.equal(on[0].text, 'makes pictures and video — ComfyUI 0.3 — a test card');
    assert.deepEqual(
      [on[2].id, on[2].group, on[2].name, on[2].text],
      ['kokoro', 'speech', 'Kokoro (built in)', '2 voices'],
    );
    assert.equal(on.length, 3, 'with an engine in use the others are not listed');
    const none = {
      ...speech,
      available: false,
      engine: '',
      voices: [],
      engines: speech.engines.map((engine) => ({
        ...engine,
        available: false,
        reason: 'npm run install-speech',
      })),
    };
    assert.deepEqual(
      connectedRows(connected(false, none))
        .slice(2)
        .map((row) => [row.id, row.on, row.text]),
      [
        ['speech-kokoro', false, 'npm run install-speech'],
        ['speech-system', false, 'npm run install-speech'],
      ],
    );
    assert.equal(
      connectedSummary(connected(true, speech)),
      'Connected: ComfyUI, Kokoro (built in).',
    );
    assert.deepEqual(connectedRows(UNKNOWN), []);
    assert.match(
      connectedSummary({ ...UNKNOWN, error: 'Failed to fetch' }),
      /could not be asked.*Failed to fetch/,
    );
  });
});

describe('the one line of a generated clip', () => {
  it('says stand-in, and whether anything could make it', () => {
    const clip = clipOf(carded());
    const can = statusOf(clip, null, ON);
    assert.deepEqual(
      [can.stage, can.text, can.button, can.can],
      ['standin', 'Stand-in — nothing generated yet', 'Generate', true],
    );
    const cannot = statusOf(clip, null, OFF);
    assert.equal(cannot.text, 'Stand-in — nothing connected can make this picture');
    assert.deepEqual([cannot.can, cannot.why], [false, NO_COMFY]);
    assert.equal(
      statusOf(clip, null, UNKNOWN).can,
      true,
      'nothing is called impossible before the server answered',
    );
    assert.equal(
      statusOf(clip, job({ status: 'unavailable' }), ON).stage,
      'standin',
      'a generator came since',
    );
  });

  it('follows a generation: starting, the queue, the percentage with the generator’s words', () => {
    const clip = clipOf(carded());
    const line = (/** @type {Record<string, any>} */ over) => statusOf(clip, job(over), ON);
    assert.equal(line({ status: 'starting' }).text, 'Starting…');
    assert.equal(line({ status: 'queued' }).text, 'Waiting for its turn…');
    assert.equal(
      line({ status: 'queued', ahead: 1 }).text,
      'Waiting — 1 generation before this one',
    );
    assert.equal(
      line({ status: 'queued', ahead: 3 }).text,
      'Waiting — 3 generations before this one',
    );
    const running = line({ progress: 42.4, message: 'KSampler: 8 of 20' });
    assert.equal(running.text, 'Generating — 42 % · KSampler: 8 of 20');
    assert.deepEqual(
      [running.stage, running.action, running.button, running.counted],
      ['making', 'cancel', 'Cancel', true],
    );
    assert.equal(line({ status: 'queued' }).counted, false);
  });

  it('says ready, failed with the reason, and cancelled', () => {
    const ready = statusOf(clipOf(made()), null, ON);
    assert.deepEqual([ready.stage, ready.text, ready.action], ['ready', 'Ready', '']);
    const clip = clipOf(carded());
    const failed = statusOf(clip, job({ status: 'error', message: 'out of memory' }), ON);
    assert.deepEqual(
      [failed.stage, failed.text, failed.button],
      ['failed', 'Failed — out of memory', 'Try again'],
    );
    assert.equal(
      statusOf(clip, job({ status: 'cancelled' }), ON).text,
      'Cancelled — nothing was generated',
    );
  });

  it('says out of date, and what changed', () => {
    const { edl, id } = made();
    const stale = updateGenerate(updateGenerate(edl, id, { prompt: 'a lake' }), id, {
      settings: { steps: 30 },
    });
    const clip = findClip(stale, id).clip;
    const changed = whatChanged(clip.generate, { ...FOREST, settings: {} }, { steps: 'Steps' });
    assert.deepEqual(changed, ['the prompt', 'Steps']);
    assert.equal(changedText(changed), 'the prompt and Steps changed');
    assert.equal(changedText(['the seed']), 'the seed changed');
    assert.equal(changedText(['a', 'b', 'c']), 'a, b and c changed');
    const status = statusOf(clip, null, ON, changed);
    assert.deepEqual(
      [status.stage, status.text, status.button],
      ['stale', 'Out of date — the prompt and Steps changed', 'Generate again'],
    );
    assert.match(statusOf(clip, null, ON).text, /^Out of date — its description changed/);
    assert.equal(
      statusOf(clip, job({ status: 'cancelled' }), ON).text,
      'Cancelled — the earlier take still plays',
    );
    const seeded = updateGenerate(edl, id, { seed: 5 });
    const second = attachTake(seeded, madeFor({ ...FOREST, seed: 5 }));
    assert.equal(statusOf(findClip(second, id).clip, null, ON).text, 'Ready — take 2 of 2');
    assert.deepEqual(
      whatChanged(
        { kind: 'speech', text: 'a', voice: 'x' },
        { kind: 'speech', text: 'b', voice: 'x' },
      ),
      ['the text'],
    );
  });

  it('counts the generations before a job: the one running and those queued earlier', () => {
    const jobs = /** @type {any[]} */ ([
      { id: 'a', type: 'generate', status: 'running', createdAt: 1 },
      { id: 'b', type: 'generate', status: 'queued', createdAt: 2 },
      { id: 'c', type: 'generate', status: 'queued', createdAt: 3 },
      { id: 'r', type: 'render', status: 'running', createdAt: 0 },
      { id: 'd', type: 'generate', status: 'complete', createdAt: 0 },
    ]);
    assert.deepEqual(
      ['a', 'b', 'c', 'zz'].map((id) => aheadOf(jobs, id)),
      [0, 1, 2, 0],
    );
  });
});

describe('where else it shows', () => {
  it('badges a stand-in, a generation and a clip that is out of date — not one that is ready', () => {
    const standin = clipOf(carded());
    assert.deepEqual(generateBadge(standin, null, ON), {
      ...{ id: 'generate', text: 'Stand-in', tone: 'warn' },
      title: 'Stand-in — nothing generated yet — see Inspector ▸ Generated',
    });
    assert.equal(generateBadge(clipOf(placed()), null, ON).text, 'Stand-in');
    const busy = generateBadge(standin, job({ progress: 76 }), ON);
    assert.deepEqual([busy.text, busy.tone], ['Gen 76%', 'busy']);
    assert.equal(generateBadge(standin, job({ status: 'queued' }), ON).text, 'Gen…');
    assert.equal(generateBadge(standin, job({ status: 'error', message: 'x' }), ON).text, 'Gen !');
    assert.equal(generateBadge(clipOf(made()), null, ON), null);
    const { edl, id } = made();
    const stale = findClip(updateGenerate(edl, id, { seed: 9 }), id).clip;
    assert.deepEqual(
      [generateBadge(stale, null, ON).text, generateBadge(stale, null, ON).tone],
      ['Out of date', 'warn'],
    );
    assert.equal(generateBadge(stale, job({ status: 'cancelled' }), ON).text, 'Out of date');
    assert.equal(generateBadge(standin, job({ status: 'cancelled' }), ON).text, 'Stand-in');
    assert.equal(generateBadge({ clipId: 'x', sourceFile: '/a.mp4' }, null, ON), null);
  });

  it('names for the export what would render as it is, and whether it can be generated first', () => {
    const { edl, id } = carded();
    assert.deepEqual(clipsWaiting(edl), [
      {
        clipId: id,
        name: 'a foggy pine forest at dawn, wide shot',
        kind: 'image',
        state: 'standin',
      },
    ]);
    const ui = (/** @type {any} */ byClip, on = true) => ({ byClip, connected: on ? ON : OFF });
    const waits = exportNoteModel(edl, ui({}));
    assert.equal(
      waits.title,
      '1 generated clip is still a stand-in: “a foggy pine forest at dawn, wide shot”.',
    );
    assert.deepEqual(
      [waits.total, waits.canMake, waits.action, waits.problem],
      [1, true, 'Generate it first', ''],
    );
    const making = exportNoteModel(edl, ui({ [id]: job({ progress: 30 }) }));
    assert.deepEqual([making.making, making.canMake], ['Generating it now — 30 %…', false]);
    const blocked = exportNoteModel(edl, ui({}, false));
    assert.equal(blocked.problem, `Nothing connected can make them: ${NO_COMFY}`);
    assert.equal(blocked.action, 'Check again');
    assert.equal(
      exportNoteModel(edl, ui({ [id]: job({ status: 'error', message: 'out of memory' }) }))
        .problem,
      'out of memory',
    );
    const done = made();
    assert.equal(exportNoteModel(done.edl, ui({})).total, 0);
    const stale = updateGenerate(done.edl, done.id, { seed: 9 });
    assert.match(exportNoteModel(stale, ui({})).title, /^1 generated clip is out of date: /);
  });
});
