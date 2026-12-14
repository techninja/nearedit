import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { ROLES } from '#utils/theme/roles.js';
import { THEME_TOKENS } from '#utils/theme/variables.js';
import { MAX_THEME_BYTES } from './limits.js';
import { createThemeSandbox } from './testkit.js';

let sand;
const MINE = {
  name: 'Mine',
  description: 'Studio in orange',
  extends: 'studio',
  roles: { accent: '#ff9a3c' },
};
const FOUR = { bg: '#101418', surface: '#1a2028', text: '#e6edf3', accent: '#4c9aff' };
const stored = (id) => JSON.parse(readFileSync(join(sand.dir, `${id}.tokens.json`), 'utf8'));
const errors = (body) => body.problems.filter((problem) => problem.level === 'error');

before(async () => {
  sand = await createThemeSandbox('theme-routes');
});
after(() => sand?.close());

describe('GET /themes', () => {
  it('lists the built-in themes before there is a library', async () => {
    const { status, body } = await sand.get('/themes');
    assert.equal(status, 200);
    assert.deepEqual(
      body.themes.map((theme) => [
        theme.id,
        theme.scheme,
        theme.source,
        theme.problems,
        theme.errors,
      ]),
      [
        ['studio', 'dark', 'builtin', 0, 0],
        ['daylight', 'light', 'builtin', 0, 0],
        ['midnight', 'dark', 'builtin', 0, 0],
        ['paper', 'light', 'builtin', 0, 0],
        ['contrast', 'dark', 'builtin', 0, 0],
      ],
    );
    const [studio] = body.themes;
    assert.deepEqual(Object.keys(studio), [
      ...[
        'id',
        'name',
        'description',
        'scheme',
        'source',
        'extends',
        'swatches',
        'problems',
        'errors',
      ],
    ]);
    assert.deepEqual(Object.keys(studio.swatches), [
      ...['bg', 'surface', 'text', 'accent', 'clipVideo', 'clipAudio', 'clipImage'],
    ]);
    assert.equal(studio.swatches.clipVideo, '#3b82f6');
    assert.equal(existsSync(sand.dir), false, 'listing creates nothing');
  });
});

describe('GET /themes/:id', () => {
  it('answers a built-in theme: as written, as a file, resolved, and for the page', async () => {
    const { status, body } = await sand.get('/themes/daylight');
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body), [
      ...['id', 'source', 'name', 'description', 'scheme', 'extends', 'theme', 'tokens'],
      ...['roles', 'variables', 'chain', 'problems'],
    ]);
    assert.equal(body.source, 'builtin');
    assert.equal(body.scheme, 'light');
    assert.deepEqual(
      Object.keys(body.roles),
      ROLES.map((role) => role.id),
    );
    assert.deepEqual(Object.keys(body.variables), [...THEME_TOKENS]);
    assert.equal(body.variables['--color-bg'], body.theme.roles.bg);
    assert.equal(body.tokens.interface.bg.$value.hex, body.theme.roles.bg);
    assert.deepEqual(body.chain, ['daylight']);
    assert.deepEqual(body.problems, []);
  });

  it('answers 404 for a theme that is not there, whatever the id looks like', async () => {
    for (const id of ['nope', 'system', 'Studio', '..%2F..%2Fregistry', 'a%00b', 'x'.repeat(60)]) {
      const { status, body } = await sand.get(`/themes/${id}`);
      assert.equal(status, 404, id);
      assert.equal(body.error, 'Theme not found');
    }
  });

  it('hands out the Design Tokens file itself', async () => {
    const res = await sand.get('/themes/studio/tokens');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^application\/design-tokens\+json/);
    assert.equal(
      res.headers.get('content-disposition'),
      'attachment; filename="studio.tokens.json"',
    );
    assert.equal(JSON.parse(res.text).$extensions.nearedit.scheme, 'dark');
    assert.match(res.text, /^ {4}"bg": \{ "\$value": \{ "colorSpace": "srgb", /m);
  });
});

describe('PUT /themes/:id', () => {
  it('stores a theme given in the plain form as a Design Tokens file', async () => {
    const { status, body } = await sand.put('/themes/mine', { theme: MINE });
    assert.equal(status, 200);
    assert.equal(body.source, 'library');
    assert.equal(body.scheme, 'dark', 'taken from the theme it extends');
    assert.deepEqual(body.chain, ['mine', 'studio']);
    assert.equal(body.variables['--color-primary'], '#ff9a3c');
    assert.equal(body.variables['--color-bg'], '#161616');
    assert.deepEqual(errors(body), []);
    assert.deepEqual(stored('mine'), toDesignTokens(normalizeTheme(MINE, 'mine')));
    assert.deepEqual(readdirSync(sand.dir), ['mine.tokens.json'], 'no part file is left');
    const again = await sand.get('/themes/mine');
    assert.deepEqual(again.body.theme, body.theme);
    const { body: list } = await sand.get('/themes');
    assert.deepEqual(list.themes.at(-1).swatches.accent, '#ff9a3c');
    assert.equal(list.themes.at(-1).extends, 'studio');
  });

  it('stores a Design Tokens document as it came, with what other tools wrote into it', async () => {
    const tokens = {
      $description: 'By hand',
      $extensions: { nearedit: { name: 'Hand', scheme: 'dark' }, 'org.other.tool': { keep: true } },
      palette: {
        $type: 'color',
        ink: { $value: { colorSpace: 'oklch', components: [0.2, 0, 0] } },
      },
      interface: {
        $type: 'color',
        bg: { $value: '{palette.ink}' },
        surface: { $value: { colorSpace: 'srgb', components: [0.13, 0.13, 0.13] } },
        text: { $value: { colorSpace: 'hsl', components: [0, 0, 91] } },
        accent: {
          $value: { colorSpace: 'srgb', components: [0.29, 0.553, 0.973], hex: '#4a8df8' },
        },
      },
    };
    const { status, body } = await sand.put('/themes/hand', { tokens });
    assert.equal(status, 200);
    assert.deepEqual(body.theme.roles, {
      bg: '#161616',
      surface: '#212121',
      text: '#e8e8e8',
      accent: '#4a8df8',
    });
    assert.equal(body.name, 'Hand');
    assert.deepEqual(stored('hand'), tokens);
    assert.equal(
      body.problems.length,
      2,
      'the token that is not a role, and a contrast note on clipComposition',
    );
    assert.match(body.problems[0].message, /palette\.ink: not a role of a theme/);
  });

  it('stores a theme whose contrast is below AA, and says so', async () => {
    const { status, body } = await sand.put('/themes/faint', {
      theme: { scheme: 'dark', roles: { ...FOUR, text: '#5a6470' } },
    });
    assert.equal(status, 200);
    assert.ok(body.problems.length > 0 && errors(body).length === 0);
    assert.match(body.problems[0].message, /^Text: #5a6470 reads at/);
    const { body: list } = await sand.get('/themes');
    const entry = list.themes.find((theme) => theme.id === 'faint');
    assert.ok(entry.problems > 0 && entry.errors === 0);
  });

  it('refuses a built-in theme, a bad id and a body without a theme', async () => {
    const builtin = await sand.put('/themes/studio', { theme: MINE });
    assert.equal(builtin.status, 403);
    assert.equal(builtin.body.error, 'Built-in themes cannot be changed');
    for (const id of ['system', 'dark', 'My%20Theme', 'UPPER', '-a', 'a.b', 'x'.repeat(41)]) {
      const { status, body } = await sand.put(`/themes/${id}`, { theme: MINE });
      assert.equal(status, 422, id);
      assert.equal(body.problems[0].path, 'id');
    }
    for (const body of [{}, { theme: 'studio' }, { tokens: [] }, null]) {
      assert.equal((await sand.put('/themes/empty', body ?? undefined)).status, 422);
    }
    assert.equal(existsSync(join(sand.dir, 'empty.tokens.json')), false);
  });

  it('refuses a theme with an error and writes nothing', async () => {
    const cases = {
      'roles.bg': { scheme: 'dark', roles: { ...FOUR, bg: 'navy' } },
      'roles.text': { scheme: 'dark', roles: { bg: '#000', surface: '#111', accent: '#39f' } },
      scheme: { roles: FOUR },
      extends: { ...MINE, extends: 'nowhere' },
    };
    for (const [path, theme] of Object.entries(cases)) {
      const { status, body } = await sand.put('/themes/wrong', { theme });
      assert.equal(status, 422, path);
      assert.equal(body.error, 'The theme does not validate');
      assert.ok(
        errors(body).some((problem) => problem.path === path),
        `${path}: ${body.detail}`,
      );
    }
    const tokens = {
      ...stored('hand'),
      interface: { $type: 'color', bg: { $value: '{no.such}' } },
    };
    const bad = await sand.put('/themes/wrong', { tokens });
    assert.equal(bad.status, 422);
    assert.match(bad.body.detail, /interface\.bg: refers to "\{no\.such\}"/);
    assert.equal(existsSync(join(sand.dir, 'wrong.tokens.json')), false);
  });

  it('refuses a theme that would extend itself by way of another', async () => {
    assert.equal(
      (await sand.put('/themes/child', { theme: { extends: 'mine', roles: {} } })).status,
      200,
    );
    const loop = await sand.put('/themes/mine', { theme: { ...MINE, extends: 'child' } });
    assert.equal(loop.status, 422);
    assert.match(loop.body.detail, /extends itself by way of "mine"/);
    assert.equal(
      stored('mine').$extensions.nearedit.extends,
      'studio',
      'the stored theme is untouched',
    );
    assert.deepEqual((await sand.get('/themes/child')).body.chain, ['child', 'mine', 'studio']);
  });

  it('refuses a theme that is too large', async () => {
    const big = { theme: { ...MINE, description: 'x'.repeat(MAX_THEME_BYTES) } };
    assert.equal((await sand.put('/themes/big', big)).status, 413);
  });
});
