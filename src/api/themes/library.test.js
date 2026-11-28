import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { THEME_TOKENS } from '#utils/theme/variables.js';
import { MAX_THEMES, MAX_THEME_BYTES } from './limits.js';
import { createThemeSandbox } from './testkit.js';

let sand;
const MINE = { name: 'Mine', extends: 'studio', roles: { accent: '#ff9a3c' } };
const FOUR = { bg: '#101418', surface: '#1a2028', text: '#e6edf3', accent: '#4c9aff' };
const stored = (id) => JSON.parse(readFileSync(join(sand.dir, `${id}.tokens.json`), 'utf8'));
const file = (theme) => toDesignTokens(normalizeTheme(theme));

before(async () => {
  sand = await createThemeSandbox('theme-library');
  await sand.put('/themes/mine', { theme: MINE });
  await sand.put('/themes/child', { theme: { extends: 'mine', roles: {} } });
  await sand.put('/themes/keep', { theme: { scheme: 'dark', roles: FOUR } });
});
after(() => sand?.close());

describe('the library on disk', () => {
  it('lists a file written by hand, a broken one with its problems rather than breaking', async () => {
    sand.write('zed.tokens.json', file({ name: 'Zed', scheme: 'light', roles: FOUR }));
    sand.write('broken.tokens.json', '{ "interface": ');
    sand.write('notes.txt', 'not a theme');
    sand.write('Bad Name.tokens.json', '{}');
    const { body } = await sand.get('/themes');
    const library = body.themes.filter((theme) => theme.source === 'library');
    assert.deepEqual(
      library.map((theme) => theme.id),
      ['broken', 'child', 'keep', 'mine', 'zed'],
    );
    const broken = await sand.get('/themes/broken');
    assert.equal(broken.status, 200);
    assert.match(broken.body.problems[0].message, /^The file cannot be read: /);
    assert.equal(
      Object.keys(broken.body.variables).length,
      THEME_TOKENS.length,
      'still a whole theme',
    );
  });

  it('reads a file again when it changes, and never follows a link or reads a huge file', async () => {
    const path = sand.write(
      'zed.tokens.json',
      file({ name: 'Zed two', scheme: 'dark', roles: FOUR }),
    );
    assert.equal((await sand.get('/themes/zed')).body.name, 'Zed two');
    const outside = join(sand.dir, '..', 'outside.json');
    writeFileSync(outside, JSON.stringify(stored('zed')));
    symlinkSync(outside, join(sand.dir, 'linked.tokens.json'));
    assert.equal((await sand.get('/themes/linked')).status, 404);
    const refused = await sand.put('/themes/linked', { theme: MINE });
    assert.equal(refused.status, 409);
    assert.equal(
      readFileSync(outside, 'utf8'),
      JSON.stringify(stored('zed')),
      'nothing was written through it',
    );
    writeFileSync(path, `{"$description":"${'x'.repeat(MAX_THEME_BYTES)}"}`);
    const huge = await sand.get('/themes/zed');
    assert.match(huge.body.problems[0].message, /larger than 64 KB and was not read/);
  });

  it('deletes a library theme, and only that', async () => {
    assert.equal((await sand.del('/themes/zed')).status, 204);
    assert.equal(existsSync(join(sand.dir, 'zed.tokens.json')), false);
    assert.equal((await sand.del('/themes/zed')).status, 404);
    assert.equal((await sand.del('/themes/studio')).status, 403);
    assert.equal((await sand.del('/themes/..%2Fregistry')).status, 404);
    assert.equal((await sand.del('/themes/linked')).status, 404);
    assert.equal(existsSync(join(sand.dir, 'linked.tokens.json')), true);
    const orphan = await sand.del('/themes/mine').then(() => sand.get('/themes/child'));
    assert.match(
      orphan.body.problems[0].message,
      /Theme "child" extends "mine", which was not found/,
    );
  });

  it('holds a bounded number of themes', async () => {
    mkdirSync(sand.dir, { recursive: true });
    const have = readdirSync(sand.dir).filter((name) =>
      /^[a-z0-9][a-z0-9_-]*\.tokens\.json$/.test(name),
    );
    for (let i = have.length - 1; i < MAX_THEMES; i += 1) sand.write(`t${i}.tokens.json`, '{}');
    const full = await sand.put('/themes/one-more', { theme: { scheme: 'dark', roles: FOUR } });
    assert.equal(full.status, 409);
    assert.match(full.body.error, /at most 500 themes/);
    assert.equal(
      (await sand.put('/themes/keep', { tokens: stored('keep') })).status,
      200,
      'replacing is fine',
    );
  });
});
