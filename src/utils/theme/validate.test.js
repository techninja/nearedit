import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contrastRatio } from '#utils/brand/color.js';
import { BUILTIN_THEMES, SYSTEM_THEMES, THEME_TABLE, builtinTheme } from './builtin/index.js';
import { CONTRAST_RULES, measure } from './contrast.js';
import { isThemeId, normalizeTheme, themeIdFrom } from './model.js';
import { effectiveTheme } from './resolve.js';
import { ROLES } from './roles.js';
import { idProblem, validateTheme } from './validate.js';

const MINE = {
  id: 'mine',
  name: 'Mine',
  scheme: 'dark',
  extends: 'studio',
  roles: { accent: '#ff9a3c' },
};
const errors = (result) => result.problems.filter((problem) => problem.level === 'error');
const paths = (result) => result.problems.map((problem) => `${problem.level} ${problem.path}`);

describe('the built-in themes', () => {
  it('are Studio, Daylight, Midnight, Paper and High contrast', () => {
    assert.deepEqual(
      BUILTIN_THEMES.map((theme) => [theme.id, theme.scheme]),
      [
        ['studio', 'dark'],
        ['daylight', 'light'],
        ['midnight', 'dark'],
        ['paper', 'light'],
        ['contrast', 'dark'],
      ],
    );
    assert.deepEqual(SYSTEM_THEMES, { light: 'daylight', dark: 'studio', contrast: 'contrast' });
    assert.deepEqual(
      Object.keys(THEME_TABLE.schemes),
      BUILTIN_THEMES.map((theme) => theme.id),
    );
    for (const theme of BUILTIN_THEMES) assert.ok(theme.name && theme.description, theme.id);
  });

  for (const theme of BUILTIN_THEMES) {
    it(`${theme.id} has no problem, contrast below AA counted as an error`, () => {
      const result = validateTheme(theme, { strict: true });
      assert.deepEqual(result.problems, []);
      assert.equal(result.valid, true);
      assert.equal(
        measure(result.effective.roles).every((pair) => pair.pass),
        true,
      );
    });
  }

  it('Studio keeps every grey free of hue, and the clips in the logo colours', () => {
    const { roles } = effectiveTheme(normalizeTheme(builtinTheme('studio')));
    const greys = ['bg', 'surface', 'surface2', 'surface3', 'border', 'text', 'muted', 'stage'];
    for (const id of [
      ...greys,
      'timeline',
      'ruler',
      'lane',
      'laneAlt',
      'grid',
      'clipPlaceholder',
    ]) {
      assert.match(roles[id], /^#([0-9a-f]{2})\1\1$/, `${id} ${roles[id]}`);
    }
    assert.deepEqual(
      [roles.clipVideo, roles.clipAudio, roles.clipImage, roles.playhead],
      ['#3b82f6', '#10b981', '#f59e0b', '#ef4444'],
    );
  });

  it('Daylight surrounds the picture with a grey free of hue', () => {
    const { roles } = effectiveTheme(normalizeTheme(builtinTheme('daylight')));
    assert.match(roles.stage, /^#([0-9a-f]{2})\1\1$/);
  });

  it('High contrast reads at 7:1 and more, with edges that show', () => {
    const { roles } = effectiveTheme(normalizeTheme(builtinTheme('contrast')));
    for (const { ink, grounds } of CONTRAST_RULES.filter((rule) => rule.least === 4.5)) {
      for (const ground of grounds) {
        const ratio = contrastRatio(roles[ink], roles[ground]);
        assert.ok(ratio >= 7, `${ink} on ${ground}: ${ratio.toFixed(2)}`);
      }
    }
    assert.ok(contrastRatio(roles.border, roles.surface) >= 4.5, 'borders');
    assert.ok(contrastRatio(roles.focus, roles.surface) >= 7, 'the focus ring');
  });
});

describe('validateTheme', () => {
  it('accepts a theme that sets one role over a theme it extends', () => {
    const result = validateTheme(MINE);
    assert.deepEqual(errors(result), []);
    assert.equal(result.effective.roles.accent, '#ff9a3c');
    assert.equal(result.effective.roles.bg, builtinTheme('studio').roles.bg);
    assert.deepEqual(result.effective.chain, ['mine', 'studio']);
    assert.deepEqual(
      Object.keys(result.effective.roles),
      ROLES.map((role) => role.id),
    );
  });

  it('takes the scheme of the theme it extends, and asks for one otherwise', () => {
    const inherited = validateTheme({ id: 'a', extends: 'daylight', roles: {} });
    assert.equal(inherited.effective.scheme, 'light');
    assert.deepEqual(errors(inherited), []);
    const none = validateTheme({
      id: 'a',
      roles: { bg: '#fff', surface: '#fff', text: '#000', accent: '#00f' },
    });
    assert.ok(paths(none).includes('error scheme'));
    assert.equal(
      none.effective.scheme,
      'light',
      'guessed from its ground, so it can still be shown',
    );
  });

  it('names what is wrong with the fields, each with its path', () => {
    const result = validateTheme({
      ...{ id: 'Bad Id', name: 7, scheme: 'dim', extends: 'no such/theme', colours: {} },
      roles: { bg: '#12', accent: 'blue', flavour: '#fff', text: '#fff', surface: '#000' },
    });
    for (const path of ['id', 'name', 'scheme', 'extends', 'roles.bg', 'roles.accent']) {
      assert.ok(paths(result).includes(`error ${path}`), path);
    }
    assert.ok(paths(result).includes('warning colours'));
    assert.ok(paths(result).includes('warning roles.flavour'));
    assert.equal(result.valid, false);
    assert.equal(validateTheme('studio').problems[0].message, 'a theme must be an object');
  });

  it('asks for the four roles no rule can find', () => {
    const result = validateTheme({ id: 'thin', scheme: 'dark', roles: { bg: '#101010' } });
    const missing = errors(result).map((problem) => problem.path);
    assert.deepEqual(missing, ['roles.surface', 'roles.text', 'roles.accent']);
  });

  it("warns about contrast in anyone's theme, and counts it an error when strict", () => {
    const faint = { ...MINE, roles: { text: '#555555', clipText: '#ffffff' } };
    const lenient = validateTheme(faint);
    assert.equal(lenient.valid, true);
    const warned = lenient.problems.filter((problem) => problem.path === 'roles.text');
    assert.ok(warned.length >= 1 && warned.every((problem) => problem.level === 'warning'));
    assert.match(warned[0].message, /^Text: #555555 reads at \d\.\d\d:1 on .+; 4\.5:1 is wanted$/);
    assert.ok(
      lenient.problems.some((problem) =>
        /Clip labels: #ffffff .* picture clips/.test(problem.message),
      ),
    );
    const strict = validateTheme(faint, { strict: true });
    assert.equal(strict.valid, false);
  });

  it('cuts a chain that cannot be followed and says where', () => {
    const library = {
      a: { id: 'a', scheme: 'dark', extends: 'b', roles: {} },
      b: { id: 'b', extends: 'a', roles: {} },
    };
    const find = (id) => library[id] || builtinTheme(id);
    const loop = validateTheme(library.a, { find });
    assert.match(errors(loop)[0].message, /Theme "b" extends itself by way of "a"/);
    const gone = validateTheme({ ...MINE, extends: 'nowhere' });
    assert.match(errors(gone)[0].message, /extends "nowhere", which was not found/);
    assert.ok(gone.effective.roles.bg, 'what it leaves open is still found, by rule');
    const deep = Object.fromEntries(
      [1, 2, 3, 4, 5, 6].map((n) => [
        `t${n}`,
        { id: `t${n}`, extends: n < 6 ? `t${n + 1}` : 'studio', roles: {} },
      ]),
    );
    const long = validateTheme(deep.t1, { find: (id) => deep[id] || builtinTheme(id) });
    assert.match(errors(long)[0].message, /has more than 5 themes in its chain/);
  });
});

describe('theme ids', () => {
  it('are lower-case file names; the preferences are not ids', () => {
    for (const id of ['studio', 'my-theme_2', '3d']) assert.equal(isThemeId(id), true, id);
    for (const id of [
      '',
      'My',
      'a b',
      '-a',
      '../x',
      'a'.repeat(41),
      'system',
      'light',
      'dark',
      5,
    ]) {
      assert.equal(isThemeId(id), false, String(id));
    }
    assert.match(idProblem('dark'), /names a preference/);
    assert.match(idProblem('Über'), /lower-case letters/);
    assert.equal(idProblem('gruvbox-dark-medium'), '');
  });

  it('can be made from a name', () => {
    assert.equal(themeIdFrom('Catppuccin Mocha'), 'catppuccin-mocha');
    assert.equal(themeIdFrom('Gruvbox dark, medium'), 'gruvbox-dark-medium');
    assert.equal(themeIdFrom('  Café — Noir!  '), 'cafe-noir');
    assert.equal(themeIdFrom('Light'), '', 'a preference is not an id');
    assert.equal(themeIdFrom('???'), '');
  });

  it('survive normalising, which keeps only what a theme holds', () => {
    const theme = normalizeTheme({
      ...MINE,
      roles: { accent: '#F90', nope: '#fff', bg: 'x' },
      extra: 1,
    });
    assert.deepEqual(theme, {
      ...{ id: 'mine', name: 'Mine', description: '', scheme: 'dark', extends: 'studio' },
      roles: { accent: '#ff9900' },
    });
    assert.equal(normalizeTheme(null).id, '');
    assert.equal(normalizeTheme({ id: 'x' }, 'given').id, 'given');
  });
});
