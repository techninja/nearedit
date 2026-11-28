/**
 * The guard: the interface takes every colour from the theme. A colour
 * written into a stylesheet or a script under `src/` fails here unless its
 * place is in the allow-list of `./colorAllow.js` (the theme itself, what is
 * painted on the picture, the logo) — and so does a custom property no
 * theme sets. Contract: docs/app-spec/THEMES.md § For component authors.
 */

import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { THEME_TOKENS } from '#utils/theme/index.js';
import { TOKENS } from '#utils/timeline/palette.js';
import { ALLOWED, SKIPPED } from './colorAllow.js';
import { cssLiterals, jsLiterals } from './colorScan.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (/** @type {string} */ path) => readFileSync(join(ROOT, path), 'utf8');
const under = (/** @type {string} */ file, /** @type {{ path: string }} */ place) =>
  place.path.endsWith('/') ? file.startsWith(place.path) : file === place.path;

/** @param {string} dir @returns {string[]} Stylesheets and scripts below it, tests left out */
function sources(dir) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (SKIPPED.some((place) => under(`${path}/`, place))) return [];
    if (entry.isDirectory()) return sources(path);
    return /\.css$|(?<!\.test)\.js$/.test(entry.name) ? [path] : [];
  });
}

const FILES = sources('src');
/** File → the colours written in it. */
const WRITTEN = new Map(
  FILES.map((file) => [file, (file.endsWith('.css') ? cssLiterals : jsLiterals)(read(file))]),
);
const sorted = (/** @type {string[]} */ list) => [...list].sort().join(' ');

describe('reading a file for colours', () => {
  const found = (/** @type {string} */ css) => cssLiterals(css).map((f) => f.literal);
  const inScript = (/** @type {string} */ js) => jsLiterals(js).map((f) => f.literal);

  it('finds hex values, colour functions and names in a stylesheet', () => {
    assert.deepEqual(found('a { color: #FFF; border: 1px solid red; }'), ['#FFF', 'red']);
    assert.deepEqual(
      found('a {\n  box-shadow: 0 0 0 2px rgb(0 0 0 / 5%), 0 1px hsl(0 0% 0%);\n}'),
      ['rgb()', 'hsl()'],
    );
    assert.deepEqual(found('a { --mine: black; background: light-dark(white, #0008) }'), [
      'black',
      'white',
      '#0008',
    ]);
    assert.deepEqual(found('a { background: color-mix(in srgb, var(--color-text) 70%, #000) }'), [
      '#000',
    ]);
    assert.deepEqual(cssLiterals('a {\n\n  fill: GrayText;\n}'), [
      { line: 3, literal: 'GrayText' },
    ]);
  });

  it('lets through what is not a colour of one’s own', () => {
    const fine = [
      'a { color: var(--color-red); fill: currentcolor; background: transparent }',
      '/* #fff */ a::after { content: "#fff"; background: url(/x.svg#f00) }',
      '#main:hover, a.red { white-space: nowrap; transition: color 0.1s; grid-area: tan }',
      'a { background: color-mix(in srgb, var(--color-primary) 12%, transparent) }',
      'a { color: rgb(from var(--color-text) r g b / 50%) }',
    ];
    for (const css of fine) assert.deepEqual(found(css), [], css);
  });

  it('finds colours in the strings of a script, also inside nested templates', () => {
    assert.deepEqual(inScript(`ctx.fillStyle = '#0f172a'; // not '#000'`), ['#0f172a']);
    assert.deepEqual(
      inScript('const a = html`<i style="color: ${on ? `rgb(1 2 3)` : `#abc`}">`;'),
      ['rgb()', '#abc'],
    );
    assert.deepEqual(inScript(`ctx.strokeStyle = "white";\nel.style.background = 'black';`), [
      'white',
      'black',
    ]);
  });

  it('does not take a private field, a regular expression or a selector for a colour', () => {
    const fine = [
      'class A { #add = 1; go() { return this.#add / 2; } }',
      'const hex = /^#[0-9a-f]{3}$|[\'"]#fff/i.test(value);',
      "document.querySelector('#app-root'); const entity = '&#128512;'; const tone = 'black';",
      'ctx.fillStyle = palette.clipShade; /* rgb(0 0 0 / 55%) */',
    ];
    for (const js of fine) assert.deepEqual(inScript(js), [], js);
  });
});

describe('colours under src/', () => {
  it('reads the stylesheets and scripts of the interface', () => {
    assert.ok(FILES.length > 500, `${FILES.length} files`);
    assert.ok(FILES.includes('src/styles/forms.css'));
    assert.ok(FILES.includes('src/utils/timeline/draw/badges.js'));
    assert.ok(!FILES.some((file) => file.startsWith('src/vendor/') || file.endsWith('.test.js')));
  });

  it('are written only where the allow-list says a colour may be', () => {
    /** @type {string[]} */
    const faults = [];
    for (const [file, written] of WRITTEN) {
      const place = ALLOWED.find((allowed) => under(file, allowed));
      const literals = written.map((finding) => finding.literal.toLowerCase());
      if (place && !place.only) continue;
      if (place?.only && sorted(literals) === sorted(place.only)) continue;
      const lines = written.map((finding) => `${file}:${finding.line}  ${finding.literal}`);
      if (place?.only) faults.push(`${file} may hold only [${place.only}] (${place.why}):`);
      faults.push(...lines);
    }
    const help =
      'A colour written here does not follow the theme. Paint with a custom property of the ' +
      'theme (docs/app-spec/THEMES.md § For component authors) or, on a picture, with one of ' +
      'src/styles/picture.css; the canvas asks its palette (src/utils/timeline/palette.js).';
    assert.deepEqual(faults, [], `${help}\n${faults.join('\n')}`);
  });

  it('has no entry in the allow-list that allows nothing any more', () => {
    for (const place of ALLOWED) {
      assert.ok(existsSync(join(ROOT, place.path)), `${place.path} is gone: remove its entry`);
      const holds = [...WRITTEN].some(([file, written]) => under(file, place) && written.length);
      assert.ok(holds, `${place.path} writes no colour now: remove its entry (${place.why})`);
      assert.ok(place.why.length > 10, `${place.path} needs a reason`);
    }
  });

  it('catches a colour put back into a drawing module or a stylesheet', () => {
    const badges = read('src/utils/timeline/draw/badges.js');
    assert.ok(badges.includes('palette.clipShade'));
    const again = badges.replace('palette.clipShade', "'rgb(0 0 0 / 55%)'");
    assert.deepEqual(jsLiterals(badges), []);
    assert.deepEqual(
      jsLiterals(again).map((f) => f.literal),
      ['rgb()'],
    );
    const forms = read('src/styles/forms.css');
    assert.deepEqual(cssLiterals(forms), []);
    const halo = forms.replace('var(--color-focus-halo)', 'rgb(37 99 235 / 15%)');
    assert.notEqual(halo, forms);
    assert.equal(cssLiterals(halo).length, 1);
  });
});

describe('custom properties', () => {
  const theme = new Set(THEME_TOKENS);
  const picture = new Set(read('src/styles/picture.css').match(/--picture-[\w-]+(?=\s*:)/g));

  it('of a colour, used in a stylesheet, are ones every theme sets', () => {
    /** @type {string[]} */
    const unknown = [];
    for (const file of FILES.filter((path) => path.endsWith('.css'))) {
      for (const [, name] of read(file).matchAll(/var\(\s*(--(?:color|shadow|picture)-[\w-]+)/g)) {
        if (!theme.has(name) && !picture.has(name)) unknown.push(`${file}  ${name}`);
      }
    }
    assert.deepEqual(unknown, [], `no theme sets these:\n${unknown.join('\n')}`);
  });

  it('of the timeline’s palette are the theme’s, and the fonts', () => {
    for (const [key, token] of Object.entries(TOKENS)) {
      assert.ok(theme.has(token) || token.startsWith('--font-'), `${key}: ${token}`);
    }
    for (const key of ['clipShade', 'clipTextInverse', 'onWarning']) assert.ok(key in TOKENS, key);
  });

  it('fixed for the picture are all in use', () => {
    const css = FILES.filter((path) => path.endsWith('.css') && !path.endsWith('/picture.css'));
    const used = new Set(css.flatMap((file) => read(file).match(/var\(--picture-[\w-]+/g) || []));
    for (const name of picture) assert.ok(used.has(`var(${name}`), `${name} is not used`);
  });
});
