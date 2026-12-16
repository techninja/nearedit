import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseColor } from '#utils/compose/color.js';
import { BUILTIN_THEMES } from './builtin/index.js';
import { TOKENS_SUFFIX, TOKENS_TYPE, fromDesignTokens, toDesignTokens } from './designTokens.js';
import { normalizeTheme } from './model.js';
import { readColor, tokenColor } from './tokens/color.js';
import { readDocument } from './tokens/document.js';
import { printTokens } from './tokens/print.js';
import { TO_SRGB } from './tokens/spaces.js';

const srgb = (hex) => ({ $value: tokenColor(hex) });
const read = (value) => readColor(value).color;
const BASE = { $extensions: { nearedit: { scheme: 'dark' } } };

describe('a theme as a Design Tokens file', () => {
  it('writes one colour token a role, in the 2025.10 form', () => {
    const doc = toDesignTokens(normalizeTheme(BUILTIN_THEMES[0]));
    assert.deepEqual(Object.keys(doc), [
      '$description',
      '$extensions',
      'interface',
      'timeline',
      'clip',
    ]);
    assert.deepEqual(doc.$extensions, { nearedit: { name: 'Studio', scheme: 'dark' } });
    assert.equal(doc.interface.$type, 'color');
    assert.deepEqual(doc.interface.bg, {
      $value: { colorSpace: 'srgb', components: [0.0863, 0.0863, 0.0863], hex: '#161616' },
    });
    assert.deepEqual(doc.clip.text.$value.hex, '#111111');
    assert.equal(TOKENS_TYPE, 'application/design-tokens+json');
    assert.equal(TOKENS_SUFFIX, '.tokens.json');
  });

  for (const theme of BUILTIN_THEMES) {
    it(`reads ${theme.id} back as it was written`, () => {
      const model = normalizeTheme(theme);
      const text = printTokens(toDesignTokens(model));
      const { theme: back, problems } = fromDesignTokens(JSON.parse(text));
      assert.deepEqual(problems, []);
      assert.deepEqual(normalizeTheme(back, theme.id), model);
    });
  }

  it('prints one token a line, and nothing is lost in printing', () => {
    const doc = toDesignTokens(normalizeTheme({ ...BUILTIN_THEMES[1], extends: 'studio' }));
    const text = printTokens(doc);
    assert.deepEqual(JSON.parse(text), doc);
    assert.ok(text.endsWith('}\n'));
    assert.match(
      text,
      /^ {4}"bg": \{ "\$value": \{ "colorSpace": "srgb", "components": \[.+\], "hex": "#f4f3f1" \} \},?$/m,
    );
    assert.match(
      text,
      /^ {2}"\$extensions": \{ "nearedit": \{ "name": "Daylight", "scheme": "light", "extends": "studio" \} \},$/m,
    );
  });

  it('reads the name, the scheme and what it extends from $extensions.nearedit', () => {
    const { theme } = fromDesignTokens({
      $description: 'Mine',
      $extensions: {
        nearedit: { name: 'My theme', scheme: 'light', extends: 'paper' },
        'org.other': 1,
      },
      interface: { $type: 'color', accent: srgb('#ff9a3c') },
    });
    assert.deepEqual(theme, {
      ...{ name: 'My theme', description: 'Mine', scheme: 'light', extends: 'paper' },
      roles: { accent: '#ff9a3c' },
    });
  });
});

describe('reading what the format allows', () => {
  it('follows references: braces, JSON Pointers, chains, and a pointer into a value', () => {
    const { theme, problems } = fromDesignTokens({
      ...BASE,
      $type: 'color',
      palette: { ink: srgb('#101010'), ground: { $value: '{palette.ink}' } },
      interface: {
        bg: { $value: '{palette.ground}' },
        surface: { $ref: '#/palette/ink' },
        text: { $ref: '#/palette/ink/$value' },
        accent: {
          $value: {
            colorSpace: 'srgb',
            components: [{ $ref: '#/palette/ink/$value/components/0' }, 0.5, 1],
          },
        },
      },
    });
    assert.deepEqual(theme.roles, {
      bg: '#101010',
      surface: '#101010',
      text: '#101010',
      accent: '#1080ff',
    });
    assert.deepEqual(
      problems.filter((problem) => problem.level === 'error'),
      [],
    );
    assert.match(problems[0].message, /palette\.ink, palette\.ground: not a role of a theme/);
  });

  it('takes the type from the nearest group, from the file, or from what is referred to', () => {
    const doc = {
      ...BASE,
      shared: { $type: 'color', blue: { $value: tokenColor('#3b82f6') } },
      interface: { accent: { $value: '{shared.blue}' }, bg: srgb('#000000') },
      clip: {
        $type: 'color',
        video: srgb('#3b82f6'),
        audio: { $type: 'dimension', $value: { value: 1, unit: 'px' } },
      },
    };
    const { theme, problems } = fromDesignTokens(doc);
    assert.deepEqual(theme.roles, { accent: '#3b82f6', clipVideo: '#3b82f6' });
    const said = problems.map((problem) => `${problem.path}: ${problem.message}`);
    assert.ok(said.includes('interface.bg: has no $type'));
    assert.ok(said.includes('clip.audio: has the type "dimension"; a role is a color'));
  });

  it('lays a group that extends another over it', () => {
    const { tokens, problems } = readDocument({
      base: { $type: 'color', a: srgb('#111111'), deep: { b: srgb('#222222') } },
      more: { $extends: '{base}', a: srgb('#333333'), deep: { c: srgb('#444444') } },
      loop: { $extends: '#/loop' },
      lost: { $extends: '{nowhere}' },
    });
    const flat = Object.fromEntries(tokens.map((token) => [token.path, read(token.value)]));
    assert.equal(flat['more.a'], '#333333', 'the local token wins');
    assert.equal(flat['more.deep.b'], '#222222', 'what is inherited stays');
    assert.equal(flat['more.deep.c'], '#444444');
    assert.equal(tokens.find((token) => token.path === 'more.deep.b').type, 'color');
    assert.deepEqual(
      problems.map((problem) => problem.path),
      ['loop', 'lost'],
    );
  });

  it('says what cannot be followed instead of guessing', () => {
    const { theme, problems } = fromDesignTokens({
      ...BASE,
      interface: {
        $type: 'color',
        bg: { $value: '{interface.surface}' },
        surface: { $value: '{interface.bg}' },
        text: { $value: '{no.such}' },
        accent: { $value: '{interface}' },
        muted: { $value: { colorSpace: 'cmyk', components: [0, 0, 0] } },
        border: { $value: { colorSpace: 'srgb', components: [1, 0] } },
        'bad.name': srgb('#000000'),
        focus: 7,
      },
    });
    assert.deepEqual(theme.roles, {});
    const said = Object.fromEntries(problems.map((problem) => [problem.path, problem.message]));
    assert.match(said['interface.bg'], /in a circle/);
    assert.match(said['interface.text'], /refers to "\{no\.such\}", which is not there/);
    assert.match(said['interface.accent'], /which is not a token/);
    assert.match(said['interface.muted'], /colour space "cmyk"/);
    assert.match(said['interface.border'], /three components/);
    assert.match(said['interface.bad.name'], /name with/);
    assert.match(said['interface.focus'], /neither a token nor a group/);
    assert.equal(fromDesignTokens([1, 2]).problems[0].message, 'must be an object');
  });
});

describe('colours of the format', () => {
  it('reads every colour space the colour module lists, as a browser does', () => {
    assert.equal(Object.keys(TO_SRGB).length, 14);
    // [components, what Chromium paints for the same colour]
    const cases = {
      srgb: [
        [1, 0, 1],
        [255, 0, 255],
      ],
      'srgb-linear': [
        [0.2, 0.5, 0.9],
        [124, 188, 243],
      ],
      hsl: [
        [330, 100, 50],
        [255, 0, 128],
      ],
      hwb: [
        [200, 20, 30],
        [51, 136, 179],
      ],
      lab: [
        [50, 20, -30],
        [133, 108, 170],
      ],
      lch: [
        [60, 40, 250],
        [63, 154, 210],
      ],
      oklab: [
        [0.6, 0.05, -0.1],
        [135, 113, 187],
      ],
      oklch: [
        [0.7, 0.1, 150],
        [111, 176, 125],
      ],
      'display-p3': [
        [0.3, 0.5, 0.7],
        [57, 129, 183],
      ],
      'a98-rgb': [
        [0.7, 0.6, 0.2],
        [189, 154, 34],
      ],
      'prophoto-rgb': [
        [0.6, 0.55, 0.3],
        [192, 155, 79],
      ],
      rec2020: [
        [0.6, 0.55, 0.3],
        [173, 150, 80],
      ],
      'xyz-d65': [
        [0.3, 0.35, 0.4],
        [133, 166, 163],
      ],
      'xyz-d50': [
        [0.3, 0.35, 0.3],
        [131, 167, 162],
      ],
    };
    assert.deepEqual(Object.keys(cases), Object.keys(TO_SRGB));
    for (const [colorSpace, [components, painted]] of Object.entries(cases)) {
      const ours = parseColor(read({ colorSpace, components })).slice(0, 3);
      const off = Math.max(...ours.map((channel, i) => Math.abs(channel - painted[i])));
      assert.ok(off <= 1, `${colorSpace}: ${ours} against ${painted}`);
    }
    assert.equal(read({ colorSpace: 'oklch', components: [0.2, 0, 0] }), '#161616');
  });

  it('clips what sRGB cannot show, reads "none" as nothing, and ignores alpha with a note', () => {
    assert.equal(read({ colorSpace: 'display-p3', components: [1, 0, 0] }), '#ff0000');
    assert.equal(read({ colorSpace: 'hsl', components: ['none', 0, 100] }), '#ffffff');
    const seeThrough = readColor({ colorSpace: 'srgb', components: [0, 0, 0], alpha: 0.5 });
    assert.equal(seeThrough.color, '#000000');
    assert.match(seeThrough.note, /alpha, which is ignored/);
    assert.equal(readColor({ colorSpace: 'srgb', components: [0, 0, 0], alpha: 1 }).note, '');
  });

  it('uses the components, not the hex fallback, and accepts the text form of older files', () => {
    assert.equal(read({ colorSpace: 'srgb', components: [0, 0, 0], hex: '#ffffff' }), '#000000');
    const old = readColor('#3B82F6');
    assert.equal(old.color, '#3b82f6');
    assert.match(old.note, /earlier draft/);
    assert.equal(readColor('blue').problem, 'is not a colour');
    assert.match(readColor(12).problem, /must be a colour/);
  });
});
