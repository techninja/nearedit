import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILTIN_THEMES } from '#utils/theme/builtin/index.js';
import { SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import {
  SWATCH_ROLES,
  aboutTheme,
  builtinEntries,
  chosenEntry,
  chosenName,
  dependents,
  menuModel,
} from './entries.js';
import { fakeThemeServer } from './fakeThemeServer.js';
import { nameFromFile, naming } from './naming.js';

const LIGHT = { dark: false, contrast: false };
const DARK = { dark: true, contrast: false };
const MORE = { dark: true, contrast: true };
const entry = (id, more = {}) => ({
  ...{ id, name: id, description: '', scheme: 'dark', source: 'library', extends: '' },
  ...{ swatches: {}, problems: 0, errors: 0, ...more },
});

describe('builtinEntries', () => {
  it('lists the five built-in themes by their own colours, as the server does', async () => {
    const server = fakeThemeServer();
    const listed = (await (await fetch('/api/themes')).json()).themes;
    server.restore();
    assert.deepEqual(builtinEntries(), listed);
    assert.deepEqual(
      builtinEntries().map((theme) => theme.id),
      BUILTIN_THEMES.map((theme) => theme.id),
    );
    const studio = builtinEntries()[0];
    assert.deepEqual(Object.keys(studio.swatches), SWATCH_ROLES);
    assert.equal(studio.swatches.bg, '#161616');
    assert.equal(studio.swatches.clipVideo, '#3b82f6', 'a colour found by rule');
  });
});

describe('chosenEntry', () => {
  it('checks the system entry while no theme is chosen', () => {
    for (const none of ['system', '', undefined, null, 7])
      assert.equal(chosenEntry(none), 'system');
  });

  it('checks a theme by its id, and the old light and dark as the two system themes', () => {
    assert.equal(chosenEntry('midnight'), 'midnight');
    assert.equal(chosenEntry('solarized-light'), 'solarized-light');
    assert.equal(chosenEntry('light'), 'daylight');
    assert.equal(chosenEntry('dark'), 'studio');
  });
});

describe('menuModel', () => {
  const themes = [
    ...builtinEntries(),
    entry('zen', { name: 'Zen' }),
    entry('ash', { name: 'Ash' }),
  ];

  it('says which theme following the system is right now', () => {
    assert.equal(menuModel([], 'system', LIGHT).system.now.id, 'daylight');
    assert.equal(menuModel([], 'system', DARK).system.now.name, 'Studio');
    assert.equal(menuModel(themes, 'paper', MORE).system.now.name, 'High contrast');
  });

  it('has the built-in themes before the list is read', () => {
    const menu = menuModel([], 'system', DARK);
    assert.equal(menu.builtin.length, 5);
    assert.deepEqual(menu.library, []);
    assert.equal(menu.system.checked, true);
    assert.equal(
      menu.builtin.some((row) => row.checked),
      false,
      'Studio shows, but is not chosen',
    );
  });

  it('checks exactly the chosen entry and keeps the order of the list', () => {
    const menu = menuModel(themes, 'ash', DARK);
    assert.deepEqual(
      menu.library.map((row) => [row.id, row.checked]),
      [
        ['zen', false],
        ['ash', true],
      ],
    );
    assert.equal(menu.system.checked, false);
    assert.equal(menu.chosen, 'ash');
    assert.equal(menuModel(themes, 'dark', LIGHT).builtin[0].checked, true, 'old "dark" is Studio');
  });

  it('checks nothing when the chosen theme is not in the list', () => {
    const menu = menuModel(themes, 'gone', DARK);
    const checked = [menu.system, ...menu.builtin, ...menu.library].filter((row) => row.checked);
    assert.deepEqual(checked, []);
  });
});

describe('names and words for a row', () => {
  const themes = [entry('base', { name: 'Base' }), entry('kid', { name: 'Kid', extends: 'base' })];

  it('names the chosen theme, from the list or by its id', () => {
    assert.equal(chosenName(themes, 'kid'), 'Kid');
    assert.equal(chosenName([], 'midnight'), 'Midnight');
    assert.equal(chosenName([], 'light'), 'Daylight');
    assert.equal(chosenName(themes, 'gone'), 'gone');
    assert.equal(chosenName(themes, 'system'), '');
  });

  it('finds the themes that build on one', () => {
    assert.deepEqual(dependents(themes, 'base'), ['Kid']);
    assert.deepEqual(dependents(themes, 'kid'), []);
  });

  it('describes a row: scheme, where it is from, what is wrong with its file', () => {
    const daylight = builtinEntries()[1];
    assert.equal(aboutTheme(daylight), `Light, built in — ${daylight.description}`);
    assert.equal(aboutTheme(entry('x')), 'Dark, in your library');
    assert.match(
      aboutTheme(entry('x', { errors: 1 })),
      /its file has a problem: what it does not give/,
    );
    assert.match(aboutTheme(entry('x', { errors: 3 })), /its file has 3 problems/);
  });
});

describe('naming', () => {
  const server = fakeThemeServer({ library: { 'solarized-light': SOLARIZED_LIGHT } });
  server.restore();
  const themes = [...builtinEntries(), entry('solarized-light', { name: 'Solarized Light' })];

  it('makes the id and the file name the server would', () => {
    assert.deepEqual(naming('Gruvbox dark, medium', themes), {
      id: 'gruvbox-dark-medium',
      file: 'gruvbox-dark-medium.tokens.json',
      issue: '',
      replaces: '',
    });
  });

  it('says which theme of the library the name would replace', () => {
    assert.equal(naming(' solarized  light ', themes).replaces, 'Solarized Light');
    assert.equal(naming('Solarized Light', themes).issue, '');
  });

  it('will not keep a theme without a name, or under a built-in theme', () => {
    assert.match(naming('  ', themes).issue, /Give the theme a name/);
    assert.match(naming('Studio', themes).issue, /“Studio” is a built-in theme/);
    assert.equal(naming('Studio', themes).id, 'studio');
    assert.match(naming('x'.repeat(81), themes).issue, /at most 80 characters/);
  });

  it('asks for letters or digits when a name makes no id', () => {
    assert.match(naming('夜', themes).issue, /makes no file name/);
    assert.match(naming('Light', themes).issue, /makes no file name/, 'a preference, not a theme');
    assert.equal(naming('夜', themes, 'yoru.yaml').id, 'yoru', 'the file name stands in');
  });

  it('reads a name off a file name', () => {
    assert.equal(nameFromFile('gruvbox-dark-medium.yaml'), 'gruvbox dark medium');
    assert.equal(nameFromFile('C:\\themes\\my_theme.tokens.json'), 'my theme');
    assert.equal(nameFromFile(''), '');
  });
});
