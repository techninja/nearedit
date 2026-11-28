import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { BUILTIN_THEMES } from '#utils/theme/builtin/index.js';
import { measure } from '#utils/theme/contrast.js';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { OLD_FORM, SCHEMES, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { printTokens } from '#utils/theme/tokens/print.js';
import { MAX_THEME_BYTES } from './limits.js';
import { createThemeSandbox } from './testkit.js';

let sand;
const stored = (id) => JSON.parse(readFileSync(join(sand.dir, `${id}.tokens.json`), 'utf8'));
const bring = (body) => sand.post('/themes/import', body);

before(async () => {
  sand = await createThemeSandbox('theme-import');
});
after(() => sand?.close());

describe('POST /themes/import', () => {
  it('says what a Base16 scheme would be without storing it', async () => {
    const { status, body } = await bring({ text: SOLARIZED_LIGHT });
    assert.equal(status, 200);
    assert.equal(body.stored, false);
    assert.equal(body.format, 'base16');
    assert.equal(body.id, 'solarized-light');
    assert.equal(body.name, 'Solarized Light');
    assert.equal(body.scheme, 'light');
    assert.equal(body.theme.roles.bg, '#fdf6e3');
    assert.equal(body.variables['--color-bg'], '#fdf6e3');
    assert.deepEqual(body.problems, []);
    assert.ok(body.notes.some((note) => note.startsWith('Accent: #268bd2 became')));
    assert.equal(body.tokens.interface.bg.$value.hex, '#fdf6e3');
    assert.equal(existsSync(sand.dir), false);
  });

  for (const [id, text] of Object.entries(SCHEMES)) {
    it(`stores ${id} when asked, and it reads everywhere`, async () => {
      const { status, body } = await bring({ text, store: true });
      assert.equal(status, 201);
      assert.equal(body.stored, true);
      assert.equal(body.id, id);
      assert.equal(body.source, 'library');
      assert.deepEqual(body.problems, []);
      assert.deepEqual(
        measure(body.roles).filter((pair) => !pair.pass),
        [],
      );
      assert.deepEqual(stored(id), body.tokens);
      const read = await sand.get(`/themes/${id}`);
      assert.deepEqual(read.body.variables, body.variables);
    });
  }

  it('does not replace a theme unless told to', async () => {
    const again = await bring({ text: SOLARIZED_LIGHT, store: true });
    assert.equal(again.status, 409);
    assert.match(again.body.error, /"solarized-light" is in the library/);
    const replaced = await bring({ text: SOLARIZED_LIGHT, store: true, replace: true });
    assert.equal(replaced.status, 201);
    const other = await bring({ text: SOLARIZED_LIGHT, store: true, id: 'sol', name: 'Sol' });
    assert.equal(other.status, 201);
    assert.equal(other.body.name, 'Sol');
    assert.equal(stored('sol').$extensions.nearedit.name, 'Sol');
  });

  it('reads the older form of a scheme, and a scheme given as JSON', async () => {
    const old = await bring({ text: OLD_FORM });
    assert.equal(old.status, 200);
    assert.equal(old.body.id, 'default-dark');
    assert.equal(old.body.scheme, 'dark');
    const colors = [...'0123456789ABCDEF'].map((digit, i) => [
      `base0${digit}`,
      old.body.theme.roles.bg && i,
    ]);
    const palette = Object.fromEntries(
      colors.map(([name, i]) => [name, `#${String(i).padStart(2, '0')}1020`]),
    );
    const json = await bring({ text: JSON.stringify({ name: 'From JSON', palette }) });
    assert.equal(json.status, 200);
    assert.equal(json.body.format, 'base16');
    assert.equal(json.body.theme.roles.bg, '#001020');
  });

  it('reads a Design Tokens file and keeps it as it came', async () => {
    const tokens = toDesignTokens(normalizeTheme({ ...BUILTIN_THEMES[2], name: 'Night shift' }));
    tokens.$extensions['org.other.tool'] = { kept: true };
    const text = printTokens(tokens);
    const seen = await bring({ text });
    assert.equal(seen.status, 200);
    assert.equal(seen.body.format, 'tokens');
    assert.equal(seen.body.id, 'night-shift');
    assert.deepEqual(seen.body.theme.roles, BUILTIN_THEMES[2].roles);
    assert.deepEqual(seen.body.notes, []);
    const kept = await bring({ text, store: true });
    assert.equal(kept.status, 201);
    assert.deepEqual(stored('night-shift'), tokens);
    const renamed = await bring({ text, store: true, name: 'Late', id: 'late' });
    assert.deepEqual(stored('late').$extensions, {
      nearedit: { name: 'Late', scheme: 'dark' },
      'org.other.tool': { kept: true },
    });
    assert.equal(renamed.body.name, 'Late');
  });

  it('refuses what is neither, with the reason', async () => {
    const cases = [
      [{}, 'text', /is required/],
      [{ text: '   ' }, 'text', /is required/],
      [{ text: 'just: words' }, 'text', /not a Base16 scheme: it has none of base00/],
      [{ text: '{ "interface": ' }, 'text', /is not JSON/],
      [{ text: SOLARIZED_LIGHT.replace(/.*base0F.*\n/, '') }, 'text', /lacks a colour for base0F/],
      [{ text: SOLARIZED_LIGHT, id: 'Not An Id' }, 'id', /lower-case letters/],
      [{ text: SOLARIZED_LIGHT, id: 'studio' }, 'id', /built-in theme/],
      [{ text: SOLARIZED_LIGHT, name: 'Dark' }, 'id', /give the theme an id/],
      [{ text: SOLARIZED_LIGHT.replace('Solarized Light', '???') }, 'id', /give the theme an id/],
    ];
    for (const [body, path, message] of cases) {
      const res = await bring(body);
      assert.equal(res.status, 422, JSON.stringify(body).slice(0, 60));
      assert.equal(res.body.problems[0].path, path);
      assert.match(res.body.problems[0].message, message);
    }
    assert.equal((await bring({ text: `# ${'x'.repeat(MAX_THEME_BYTES)}` })).status, 413);
  });

  it('refuses to store a file that has an error, and says which', async () => {
    const tokens = { $extensions: { nearedit: { name: 'Half' } }, interface: { $type: 'color' } };
    const seen = await bring({ text: JSON.stringify(tokens) });
    assert.equal(seen.status, 200, 'looking is always allowed');
    assert.ok(
      seen.body.problems.some((problem) => problem.path === 'scheme' && problem.level === 'error'),
    );
    const kept = await bring({ text: JSON.stringify(tokens), store: true });
    assert.equal(kept.status, 422);
    assert.equal(existsSync(join(sand.dir, 'half.tokens.json')), false);
    assert.equal(
      readdirSync(sand.dir).some((name) => name.endsWith('.part')),
      false,
    );
  });
});
