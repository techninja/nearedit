import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Every example is checked and drawn through the command line, as a reader
 * would — on a copy: drawing a frame renders an example's music first, into
 * `.nearedit/music/` beside the document, and that belongs in no repository.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/**
 * `songs`: the music clips of an example — songs for the synth, rendered on demand.
 * @type {{ file: string, clips: number, time: number, songs: number, path?: string }[]}
 */
const EXAMPLES = [
  { file: 'made-from-nothing/made-from-nothing.json', clips: 36, time: 12, songs: 11 },
  { file: 'falling-logos/falling-logos.json', clips: 3, time: 3, songs: 0 },
  { file: 'logo-sting/opening.json', clips: 15, time: 3, songs: 1 },
  { file: 'logo-sting/opening-tall.json', clips: 15, time: 3, songs: 1 },
  { file: 'logo-sting/wipe.json', clips: 9, time: 0.2, songs: 1 },
  { file: 'logo-sting/wipe-tall.json', clips: 9, time: 0.2, songs: 1 },
];

/** Brand kits kept as folders: what `nearedit kit` must find in each. */
const KITS = [{ folder: 'examples/kits/nearedit', files: ['logo.png', 'mark.png'] }];

/**
 * @param {...string} args
 * @returns {{ code: number|null, out: string, err: string }}
 */
function nearedit(...args) {
  const run = spawnSync(process.execPath, ['bin/nearedit.js', ...args], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  return { code: run.status, out: run.stdout, err: run.stderr };
}

describe('examples through the command line', () => {
  /** @type {string} */
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'nearedit-examples-'));
    EXAMPLES.forEach((example, i) => {
      // A copy of its folder for every example — documents that share a song would
      // share its rendering: the documents and the pictures they draw, never a
      // rendering somebody left beside them.
      const folder = dirname(example.file);
      cpSync(join(ROOT, 'examples', folder), join(dir, String(i), folder), {
        recursive: true,
        filter: (from) => !from.includes('.nearedit'),
      });
      example.path = join(dir, String(i), example.file);
    });
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  for (const example of EXAMPLES) {
    const { file, clips, time, songs } = example;
    const NOT_YET = /warning .*music clip not rendered yet: "nearedit render" and "frame"/g;

    it(`${file} is valid`, () => {
      const { code, out, err } = nearedit('validate', example.path);
      assert.equal(code, 0, err);
      assert.match(out, new RegExp(`valid — .*, ${clips} clips`));
      // Its songs wait to be rendered — said once each — and nothing else is amiss.
      const said = `${out}${err}`;
      assert.equal((said.match(NOT_YET) || []).length, songs);
      assert.equal((said.replace(NOT_YET, '').match(/warning /g) || []).length, 0, said);
    });

    it(`${file} draws a frame${songs ? ', rendering its music first' : ''}`, () => {
      const png = join(dir, `${basename(file, '.json')}.png`);
      const { code, err } = nearedit('frame', example.path, '--time', String(time), '-o', png);
      assert.equal(code, 0, err);
      assert.ok(statSync(png).size > 20000, 'the frame is not an empty picture');
      const music = join(dirname(example.path), '.nearedit', 'music');
      if (!songs) return assert.equal(existsSync(music), false);
      const renderings = readdirSync(music).filter((name) => name.endsWith('.wav'));
      assert.equal(renderings.length, songs, 'one rendering for every song');
      // With its music rendered the document has nothing left to say.
      const { out, err: warned } = nearedit('validate', example.path);
      assert.doesNotMatch(out + warned, /warning/i);
    });
  }

  it('leaves nothing beside the examples in the repository', () => {
    for (const folder of new Set(EXAMPLES.map(({ file }) => dirname(file)))) {
      assert.equal(existsSync(join(ROOT, 'examples', folder, '.nearedit')), false, folder);
    }
  });

  for (const { folder, files } of KITS) {
    it(`${folder} is a valid kit that brings its logo files`, () => {
      const { code, out, err } = nearedit('kit', folder, '--json');
      assert.equal(code, 0, err);
      const kit = JSON.parse(out);
      assert.equal(kit.valid, true);
      assert.deepEqual([kit.errors, kit.warnings], [[], []]);
      assert.deepEqual(kit.files.map((entry) => entry.name).sort(), files);
      assert.ok(
        kit.files.every((entry) => entry.used.length),
        'every file is named by a token',
      );
    });
  }
});
