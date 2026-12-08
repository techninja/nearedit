/**
 * Narration from a shell: a hand-written document with speech clips is
 * validated, given its silent stand-ins, spoken by `nearedit generate` —
 * here by the pretend worker that stands in for Python and the model — and
 * rendered, while a stand-in and after. The clips take the length of what
 * was said. The tool runs as a process of its own.
 */
import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { useWorker } from '../../tests/speech/kit.js';
import { createFixture, film, probe } from './testkit.js';

const said = (
  /** @type {number} */ start,
  /** @type {number} */ end,
  /** @type {string} */ text,
) => ({
  ...{ timelineStart: start, timelineEnd: end },
  generate: { kind: 'speech', text, voice: 'af_heart' },
});
/** Footage, and two paragraphs of narration under it, their lengths guessed by hand. */
const document = () => ({
  ...{ fps: 30, resolution: '320x180' },
  tracks: [
    { type: 'video', clips: [film(0, 4)] },
    {
      type: 'audio',
      clips: [
        said(0, 2, 'Every edit starts with a cut.'),
        said(2, 4, 'Then comes the second one.'),
      ],
    },
  ],
});

describe('nearedit generate, for narration', () => {
  let fx;
  /** @type {Record<string, string>} The pretend worker as the built-in engine */
  let voice;
  /** Nothing that can speak, and nobody to listen. */
  const none = {
    SPEECH_PROVIDER: 'kokoro',
    SPEECH_PYTHON: '/no/python',
    TRANSCRIBE_PROVIDER: 'none',
  };
  const kept = { ...process.env };
  /** The tool runs with this process's settings: set them for one test. */
  const settings = (/** @type {Record<string, string>} */ wanted) => {
    for (const name of ['SPEECH_MODEL', 'SPEECH_VOICES', ...Object.keys(none)])
      delete process.env[name];
    Object.assign(process.env, wanted);
  };
  const made = () => join(fx.project, '.nearedit', 'generate');
  const seconds = (/** @type {string} */ file) => Number(probe(file)[0].duration);

  before(() => {
    fx = createFixture();
    // The pretend worker: 0.25 s a word and 0.3 s more — 1.8 s and 1.55 s for these two.
    const files = useWorker({ root: fx.root, data: fx.root });
    voice = {
      ...{ SPEECH_PROVIDER: 'kokoro', SPEECH_PYTHON: files.python, SPEECH_MODEL: files.model },
      ...{ SPEECH_VOICES: files.voices, TRANSCRIBE_PROVIDER: 'none' },
    };
  });
  beforeEach(() => settings(none));
  after(() => {
    for (const name of Object.keys(voice)) {
      if (kept[name] === undefined) delete process.env[name];
      else process.env[name] = kept[name];
    }
    fx.remove();
  });

  it('validates hand-written narration and says that nothing was made for it', () => {
    const doc = fx.save('told.json', document());
    const { code, out } = fx.cli('validate', doc);
    assert.equal(code, 0, out);
    assert.match(
      out,
      /warning tracks\[1\]\.clips\[0\]\.generate: generated clip with nothing made yet: it is silent, and as long as a guess/,
    );
    assert.match(out, /valid — 320x180 at 30 fps, 4 s, 3 clips \(2 warnings\)/);
    const odd = document();
    odd.tracks[1].clips[0].generate.speed = 'fast';
    const refused = fx.cli('validate', fx.save('odd.json', odd));
    assert.match(refused.out, /generate\.speed: "fast" was read as 1/);
  });

  it('makes silent stand-ins as long as the text takes, which render — with a warning', () => {
    const doc = fx.save('told.json', document());
    const cards = fx.cli('generate', doc, '--standins');
    assert.equal(cards.code, 0, cards.err);
    const files = cards.out.trim().split('\n');
    assert.equal(files.length, 2);
    assert.ok(files.every((file) => /\.nearedit\/generate\/[0-9a-f]{20}\.wav$/.test(file)));
    assert.ok(Math.abs(seconds(files[0]) - 1.892) < 0.01, `${seconds(files[0])} s`);
    assert.match(
      cards.err,
      /2 narration clip\(s\) are silent stand-ins: nothing was spoken for them/,
    );
    const sidecar = JSON.parse(readFileSync(`${files[0]}.nearedit.json`, 'utf8'));
    assert.deepEqual(
      [sidecar.transcript.length, sidecar.transcriptProvider],
      [6, 'estimate'],
      'the script is there before anything is spoken',
    );
    const { out } = fx.cli('validate', doc);
    assert.match(out, /generated clip still a stand-in: silence is heard in its place/);
    assert.match(
      out,
      /narration is as long as what was said: it plays at 0–1\.867 s \(the document says 0–2 s\)/,
    );
    assert.match(
      out,
      /it plays at 1\.867–3\.6 s \(the document says 2–4 s\)/,
      'the second keeps touching the first',
    );
    const told = join(fx.root, 'told.mp4');
    const render = fx.cli('render', doc, '-o', told);
    assert.equal(render.code, 0, render.err);
    assert.match(
      render.err,
      /warning tracks\[1\]\.clips\[0\]\.generate: generated clip still a stand-in/,
    );
    assert.deepEqual(
      probe(told).map((stream) => stream.codec_type),
      ['video', 'audio'],
    );
  });

  it('says why nothing could be spoken, and exits with 1', () => {
    const doc = fx.save('told.json', document());
    const { code, err } = fx.cli('generate', doc);
    assert.equal(code, 1);
    assert.match(err, /cannot generate “Every edit starts with a cut\.”: /);
    assert.match(err, /2 narration clip\(s\) are silent stand-ins/);
  });

  it('speaks the paragraphs, and the document then plays what was said', () => {
    const doc = fx.save('told.json', document());
    settings(voice);
    const spoken = fx.cli('generate', doc);
    assert.equal(spoken.code, 0, spoken.err);
    assert.match(spoken.err, /generating “Every edit starts with a cut\.”/);
    const files = spoken.out.trim().split('\n');
    assert.deepEqual(
      files.map((file) => Math.round(seconds(file) * 100) / 100),
      [1.8, 1.55],
    );
    const words = JSON.parse(readFileSync(`${files[1]}.nearedit.json`, 'utf8'));
    assert.deepEqual(
      [
        words.transcript.map((/** @type {any} */ one) => one.word).join(' '),
        words.transcriptProvider,
      ],
      ['Then comes the second one.', 'kokoro'],
    );
    assert.equal(words.source.creator, 'Kokoro — af_heart');
    const again = fx.cli('generate', doc);
    assert.deepEqual([again.code, again.out], [0, ''], 'nothing is spoken twice');
    assert.match(again.err, /every generated clip has its take: nothing to do/);
    const { out } = fx.cli('validate', doc);
    assert.doesNotMatch(out, /stand-in|out of date|was read as|were usable/);
    assert.match(out, /it plays at 0–1\.8 s \(the document says 0–2 s\)/);
    assert.match(out, /it plays at 1\.8–3\.333 s \(the document says 2–4 s\)/);
    const told = join(fx.root, 'spoken.mp4');
    const render = fx.cli('render', doc, '-o', told);
    assert.equal(render.code, 0, render.err);
    assert.doesNotMatch(render.err, /stand-in/);
    assert.equal(probe(told).length, 2);
    // A changed sentence: one paragraph is out of date, and only that one is spoken again.
    const edited = document();
    edited.tracks[1].clips[1].generate.text = 'Then comes the third one, at last.';
    const changed = fx.save('told.json', edited);
    const redo = fx.cli('generate', changed);
    assert.equal(redo.code, 0, redo.err);
    assert.equal(redo.out.trim().split('\n').length, 1);
    assert.doesNotMatch(redo.err, /generating “Every edit/);
    assert.equal(readdirSync(made()).filter((name) => name.endsWith('.wav')).length, 5);
  });
});
