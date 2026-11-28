import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CATPPUCCIN_MOCHA, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { fakeThemeServer } from './fakeThemeServer.js';
import {
  movedSummary,
  problemSentence,
  readNotes,
  readProblems,
  refusalWords,
} from './plainWords.js';

const FOG = JSON.stringify({
  $extensions: { nearedit: { name: 'Fog', scheme: 'light' } },
  interface: {
    $type: 'color',
    bg: { $value: { colorSpace: 'srgb', components: [0.9, 0.9, 0.9] } },
    surface: { $value: { colorSpace: 'srgb', components: [0.95, 0.95, 0.95] } },
    text: { $value: { colorSpace: 'srgb', components: [0.6, 0.6, 0.6] } },
    accent: { $value: { colorSpace: 'srgb', components: [0.1, 0.3, 0.7] } },
  },
});
const HALF = JSON.stringify({
  $extensions: { nearedit: { name: 'Half' } },
  interface: { $type: 'color', bg: { $value: '#101010' } },
  palette: { x: { $value: '12px', $type: 'dimension' } },
});

/** What the stand-in server (the real model) answers for a file. */
async function imported(text) {
  const server = fakeThemeServer();
  const res = await fetch('/api/themes/import', { method: 'POST', body: JSON.stringify({ text }) });
  server.restore();
  return { status: res.status, body: await res.json() };
}

describe('readNotes', () => {
  it('reads which colours a Base16 import moved, from what to what', async () => {
    const { body } = await imported(SOLARIZED_LIGHT);
    const { moved, other } = readNotes(body.notes);
    assert.equal(moved.length, 11);
    assert.deepEqual(other, []);
    assert.deepEqual(moved[0], { what: 'Text', from: '#586e75', to: '#4d6167', least: '4.5' });
    assert.equal(moved.at(-1).what, 'Selection');
    assert.equal(moved.at(-1).least, '3');
    assert.equal(movedSummary(moved), '11 colours were moved to stay readable');
  });

  it('counts one colour as one, and none as nothing to say', async () => {
    const { body } = await imported(CATPPUCCIN_MOCHA);
    assert.equal(movedSummary(readNotes(body.notes).moved), '1 colour was moved to stay readable');
    assert.equal(movedSummary([]), '');
    assert.deepEqual(readNotes(undefined), { moved: [], other: [] });
  });

  it('keeps a note it cannot read as it is', () => {
    assert.deepEqual(readNotes(['Something else happened']).other, ['Something else happened']);
  });
});

describe('readProblems', () => {
  it('says what is missing by the name of the role and what it colours', async () => {
    const { body } = await imported(HALF);
    const { errors, warnings } = readProblems(body.problems);
    assert.deepEqual(errors, [
      'It does not say whether it is light or dark',
      'Surface is missing — panels, bars, cards, dialogs and menus',
      'Text is missing — what is read: labels, values, titles',
      'Accent is missing — the main button, links, what is chosen, the play button, the loop',
    ]);
    assert.deepEqual(warnings, [
      'interface.bg is written as text, the form of an earlier draft: 2025.10 writes an object',
      'Palette.x: not a role of a theme, left as it is',
    ]);
  });

  it('gathers the contrast warnings of one ink into one line', async () => {
    const { body } = await imported(FOG);
    assert.ok(body.problems.length > 5, `${body.problems.length} warnings from the server`);
    const { errors, warnings } = readProblems(body.problems);
    assert.deepEqual(errors, []);
    assert.equal(
      warnings[0],
      'Text may be hard to read on ground, surface, quiet fill, strong fill and ruler: 2.28:1 at worst, 4.5:1 is wanted',
    );
    assert.ok(warnings.length < body.problems.length);
    assert.ok(warnings.every((line) => / may be hard to read on /.test(line)));
  });

  it('has nothing to say about a theme without problems', () => {
    assert.deepEqual(readProblems([]), { errors: [], warnings: [] });
    assert.deepEqual(readProblems(undefined), { errors: [], warnings: [] });
  });

  it('puts a field and a role into a sentence', () => {
    const say = (path, message) => problemSentence({ path, message, level: 'error' });
    assert.equal(
      say('roles.accent', 'must be a colour: #rgb or #rrggbb'),
      'Accent must be a colour: #rgb or #rrggbb',
    );
    assert.equal(
      say('id', '"studio" is a built-in theme: choose another id'),
      '"studio" is a built-in theme: choose another id',
    );
    assert.equal(say('id', 'must be lower-case letters'), 'The id must be lower-case letters');
    assert.equal(
      say('extends', 'Theme "a" extends "b", which was not found'),
      'Theme "a" extends "b", which was not found',
    );
  });
});

describe('refusalWords', () => {
  it('says why a text is not a theme', async () => {
    const refused = await imported('hello world');
    assert.equal(refused.status, 422);
    assert.deepEqual(refusalWords(refused), {
      error: 'This could not be read as a theme.',
      problems: ['The text is not a Base16 scheme: it has none of base00 … base0F'],
    });
    const broken = await imported('{ "interface": ');
    assert.match(refusalWords(broken).problems[0], /^The text is not JSON: /);
  });

  it('says when a file is too large, and passes on anything else', () => {
    assert.match(
      refusalWords({ status: 413, message: 'A theme may be at most 64 KB' }).error,
      /too large/,
    );
    assert.deepEqual(
      refusalWords({ status: 409, message: 'The library is full', body: { detail: '500 themes' } }),
      {
        error: 'The library is full — 500 themes',
        problems: [],
      },
    );
    assert.equal(refusalWords(new TypeError('Failed to fetch')).error, 'Failed to fetch');
    assert.equal(refusalWords(null).error, 'The server did not answer');
  });
});
