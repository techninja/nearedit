import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFixture, film } from './testkit.js';

/** Credits on the command line: credits, validate, help, kit. */

const FOREST = {
  ...{ title: 'Foggy forest', creator: 'A. Person', provider: 'openverse', license: 'cc-by-4.0' },
  url: 'https://www.flickr.com/photos/a/1',
};
const SOURCE = {
  ...{ provider: 'openverse', id: 'abc', title: 'Harbour at dusk', creator: 'Lin Okafor' },
  ...{ pageUrl: 'https://www.flickr.com/photos/b/2', license: 'cc-by-sa-4.0' },
};

describe('nearedit: credits', () => {
  /** @type {ReturnType<typeof createFixture>} */
  let fx;
  /** Two stills after each other; the second with or without its credit. */
  const doc = (second = {}) => ({
    fps: 30,
    resolution: '320x180',
    tracks: [
      {
        type: 'video',
        clips: [
          { ...film(0, 2, 'stock/forest.png'), credit: FOREST },
          { ...film(2, 4, 'stock/harbour.png'), ...second },
          film(4, 6),
        ],
      },
    ],
  });

  before(() => {
    fx = createFixture();
    mkdirSync(join(fx.project, 'stock'));
    for (const [name, color] of [
      ['forest', 'green'],
      ['harbour', 'navy'],
    ]) {
      const file = join(fx.project, 'stock', `${name}.png`);
      const made = spawnSync('ffmpeg', [
        ...['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${color}:s=320x180`],
        ...['-frames:v', '1', file],
      ]);
      assert.equal(made.status, 0, String(made.stderr));
    }
    // Where the second picture came from, as a fetch leaves it beside the file.
    const harbour = join(fx.project, 'stock', 'harbour.png');
    const sidecar = { source: SOURCE, _sourceMtime: statSync(harbour).mtimeMs };
    writeFileSync(`${harbour}.nearedit.json`, JSON.stringify(sidecar));
  });
  after(() => fx.remove());

  it('writes the credits beside the document and prints the path', () => {
    const path = fx.save(
      'trip.json',
      doc({ credit: { title: 'Harbour at dusk', license: 'cc0-1.0' } }),
    );
    const { code, out, err } = fx.cli('credits', path);
    assert.equal(code, 0, err);
    const file = join(fx.project, 'trip.credits.txt');
    assert.equal(out.trim(), file);
    assert.equal(err, '');
    assert.equal(
      readFileSync(file, 'utf8'),
      [
        'Credits',
        '',
        '“Foggy forest” by A. Person — CC BY 4.0 — https://www.flickr.com/photos/a/1',
        '“Harbour at dusk” — CC0 1.0',
        '',
        'Pictures may have been cropped, resized or moved over for this video.',
        '',
      ].join('\n'),
    );
  });

  it('writes Markdown when asked, or when the output is named so', () => {
    const path = fx.save('trip.json', doc());
    const asked = fx.cli('credits', path, '--format', 'md');
    assert.equal(asked.out.trim(), join(fx.project, 'trip.credits.md'));
    const named = fx.cli('credits', path, '-o', join(fx.root, 'out', 'thanks.md'));
    assert.equal(named.code, 0, named.err);
    const text = readFileSync(join(fx.root, 'out', 'thanks.md'), 'utf8');
    assert.match(
      text,
      /^## Credits\n\n- “\[Foggy forest\]\(https:\/\/www\.flickr\.com\/photos\/a\/1\)” by A\. Person — \[CC BY 4\.0\]\(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)\n/,
    );
    assert.equal(fx.cli('credits', path, '--format', 'pdf').code, 2);
    assert.equal(fx.cli('credits').code, 2);
  });

  it('names a clip whose file must be credited and that carries no credit', () => {
    const path = fx.save('owing.json', doc());
    const { code, out, err } = fx.cli('credits', path);
    assert.equal(code, 0);
    assert.match(
      err,
      /^warning tracks\[0\]\.clips\[1\]\.credit: “Harbour at dusk” is under CC BY-SA 4\.0, which asks for a credit, and the clip carries none$/m,
    );
    assert.doesNotMatch(readFileSync(out.trim(), 'utf8'), /Harbour/);
  });

  it('writes nothing, and says so, when no clip carries a credit', () => {
    const bare = {
      fps: 30,
      resolution: '320x180',
      tracks: [{ type: 'video', clips: [film(0, 2)] }],
    };
    const path = fx.save('bare.json', bare);
    const { code, out, err } = fx.cli('credits', path);
    assert.deepEqual([code, out], [0, '']);
    assert.match(err, /no clip that is seen or heard carries a credit — nothing was written/);
    assert.equal(existsSync(join(fx.project, 'bare.credits.txt')), false);
  });

  it('validate warns for a credit that is owed, incomplete or cannot be honoured', () => {
    const owing = fx.cli('validate', fx.save('owing.json', doc()), '--json');
    assert.equal(owing.code, 0, owing.err);
    const report = JSON.parse(owing.out);
    assert.equal(report.valid, true);
    assert.deepEqual(report.warnings, [
      {
        path: 'tracks[0].clips[1].credit',
        message:
          '“Harbour at dusk” is under CC BY-SA 4.0, which asks for a credit, and the clip carries none',
      },
    ]);
    const fine = fx.cli(
      'validate',
      fx.save(
        'fine.json',
        doc({ credit: { title: 'Harbour', creator: 'L', license: 'cc-by-sa-4.0' } }),
      ),
    );
    assert.match(fine.out, /fine\.json: valid — 320x180 at 30 fps, 6 s, 3 clips$/m);
    const odd = doc({ credit: { license: 'cc-by-nd-4.0', url: 'https://x.example/1' } });
    const said = fx.cli('validate', fx.save('odd.json', odd));
    assert.equal(said.code, 0);
    assert.match(
      said.out,
      /warning tracks\[0\]\.clips\[1\]\.credit: the credit names neither a title nor a creator, and CC BY-ND 4\.0 asks for them/,
    );
    assert.match(
      said.out,
      /warning tracks\[0\]\.clips\[1\]\.credit: CC BY-ND 4\.0 does not allow changing the work/,
    );
    // A credit that is not clean is repaired on the way in, and said.
    const dirty = fx.cli(
      'validate',
      fx.save('dirty.json', doc({ credit: { title: 'T', url: 'javascript:1' } })),
    );
    assert.equal(dirty.code, 0, dirty.out);
  });

  it('is listed in the help, with a page of its own', () => {
    const overview = fx.cli('help').out;
    assert.match(
      overview,
      /^ {2}nearedit credits {2}<edl\.json> \[--format txt\|md\] \[-o file\]$/m,
    );
    const page = fx.cli('help', 'credits').out;
    assert.match(page, /^nearedit credits <edl\.json> \[--format txt\|md\] \[-o file\]/);
    assert.match(page, /--format <txt\|md>/);
    assert.equal(fx.cli('credits', '--help').out, page);
    assert.match(fx.cli('credit').err, /Did you mean "credits"\?/);
  });

  it('shows the credits card among the elements of a kit', () => {
    const { code, out } = fx.cli('kit', 'builtin:documentary');
    assert.equal(code, 0);
    assert.match(
      out,
      /^ {2}credits\*? +segment, 6 s +title, c1\?, c2\?, c3\?, c4\?, c5\?, c6\?, note\?$/m,
    );
    const json = JSON.parse(fx.cli('kit', 'builtin:clean', '--json').out);
    assert.equal(json.elements.length, 10);
    assert.equal(json.defaults.credits, 'credits');
    assert.deepEqual(json.errors, []);
  });
});
