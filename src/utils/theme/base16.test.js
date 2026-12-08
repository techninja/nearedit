import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contrastRatio, luminance } from '#utils/brand/color.js';
import { BASE16_NAMES, parseBase16 } from './base16.js';
import { BASE16_ROLES, fromBase16 } from './base16Map.js';
import { measure } from './contrast.js';
import { CLIP_ROLE_IDS } from './rolesTimeline.js';
import {
  CATPPUCCIN_MOCHA,
  GRUVBOX_DARK_MEDIUM,
  OLD_FORM,
  SCHEMES,
  SOLARIZED_LIGHT,
} from './testSchemes.js';
import { validateTheme } from './validate.js';

const scheme = (text) => parseBase16(text).scheme;
const themed = (text, id = 'imported') => {
  const { theme, notes } = fromBase16(scheme(text));
  return { theme, notes, ...validateTheme({ ...theme, id }) };
};

describe('parseBase16', () => {
  it('reads a scheme file: name, author, variant and the sixteen colours', () => {
    const read = scheme(CATPPUCCIN_MOCHA);
    assert.equal(read.name, 'Catppuccin Mocha');
    assert.equal(read.author, 'https://github.com/catppuccin/catppuccin');
    assert.equal(read.variant, 'dark');
    assert.equal(read.colors.length, 16);
    assert.equal(read.colors[0], '#1e1e2e', 'a comment after the value is not part of it');
    assert.equal(read.colors[13], '#89b4fa');
    assert.equal(BASE16_NAMES[10], 'base0A');
  });

  it('reads the older form: scheme for the name, colours without #', () => {
    const read = scheme(OLD_FORM);
    assert.equal(read.name, 'Default Dark');
    assert.equal(read.variant, '');
    assert.equal(read.colors[0], '#181818');
    assert.equal(read.colors[15], '#a16946');
  });

  it('takes any case, either quote, Windows line ends, and ignores what it does not know', () => {
    const text = GRUVBOX_DARK_MEDIUM.replace(/"/g, "'")
      .replace(/base0A/, 'base0a')
      .replace(/\n/g, '\r\n')
      .concat('slug: "gruvbox"\r\n  base10: "#000000"\r\n');
    assert.deepEqual(scheme(text).colors, scheme(GRUVBOX_DARK_MEDIUM).colors);
  });

  it('says why a text is not a scheme', () => {
    assert.match(parseBase16('hello: world').problem, /none of base00/);
    const short = SOLARIZED_LIGHT.replace(/.*base0F.*\n/, '').replace('"#dc322f"', '"red"');
    assert.equal(parseBase16(short).problem, 'lacks a colour for base08, base0F');
    assert.equal(parseBase16(null).problem, 'is not text');
    assert.match(parseBase16('x'.repeat(20000)).problem, /too long/);
    assert.equal(parseBase16('').scheme, null);
  });
});

describe('fromBase16', () => {
  it('maps the sixteen colours onto the roles by rule', () => {
    const { theme } = themed(GRUVBOX_DARK_MEDIUM);
    const b = scheme(GRUVBOX_DARK_MEDIUM).colors;
    assert.equal(theme.name, 'Gruvbox dark, medium');
    assert.match(theme.description, /^A Base16 scheme by Dawid Kurek/);
    assert.equal(theme.scheme, 'dark');
    assert.deepEqual(
      [theme.roles.bg, theme.roles.surface, theme.roles.text, theme.roles.surface3],
      [b[0], b[1], b[5], b[2]],
    );
    assert.equal(theme.roles.muted, b[4], "the scheme's own quiet text, where it reads");
    assert.equal(theme.roles.clipAudio, b[0xb]);
    assert.equal(theme.roles.warning, b[0xa]);
    assert.equal(BASE16_ROLES.accent, 0xd);
    assert.match(theme.roles.stage, /^#([0-9a-f]{2})\1\1$/, 'a surround without hue');
  });

  for (const [id, text] of Object.entries(SCHEMES)) {
    it(`${id}: every pair that must read does, with nothing tuned by hand`, () => {
      const result = themed(text, id);
      assert.deepEqual(result.problems, []);
      assert.equal(result.valid, true);
      const failing = measure(result.effective.roles).filter((pair) => !pair.pass);
      assert.deepEqual(failing, []);
    });
  }

  it('gives a pastel scheme dark clip labels that read on every clip', () => {
    const { effective, notes } = themed(CATPPUCCIN_MOCHA);
    const { roles } = effective;
    assert.ok(luminance(roles.clipText) < 0.05, `dark ink: ${roles.clipText}`);
    for (const id of CLIP_ROLE_IDS) {
      const ratio = contrastRatio(roles.clipText, roles[id]);
      assert.ok(ratio >= 4.5, `${id} ${roles[id]}: ${ratio.toFixed(2)}`);
    }
    assert.equal(roles.clipVideo, '#89b4fa', 'pastel clips keep the colours of the scheme');
    assert.deepEqual(notes, ['Placeholders: #45475a became #81828f to read at 4.5:1']);
  });

  it("leaves quiet text to the rule when the scheme's own would not read", () => {
    const { theme, effective } = themed(CATPPUCCIN_MOCHA);
    assert.equal('muted' in theme.roles, false, '#585b70 on #1e1e2e is 2.6:1');
    assert.ok(contrastRatio(effective.roles.muted, effective.roles.surface) >= 4.5);
  });

  it('moves what carries text in a low-contrast light scheme, and says so', () => {
    const { theme, notes, effective } = themed(SOLARIZED_LIGHT);
    assert.equal(theme.scheme, 'light');
    assert.notEqual(theme.roles.accent, '#268bd2');
    assert.ok(luminance(theme.roles.accent) < luminance('#268bd2'), 'darker, same hue');
    assert.ok(
      notes.some((note) => /^Accent: #268bd2 became #[0-9a-f]{6} to read at 4\.5:1$/.test(note)),
    );
    assert.ok(notes.some((note) => note.startsWith('Warning: #b58900 became')));
    assert.ok(contrastRatio(effective.roles.text, effective.roles.surface) >= 4.5);
    assert.notEqual(
      theme.roles.surface3,
      '#93a1a1',
      'a strong fill text would not read on is left to the rule',
    );
  });

  it('tells light from dark by the colours when the file does not say', () => {
    assert.equal(fromBase16(scheme(OLD_FORM)).theme.scheme, 'dark');
    const flipped = {
      ...scheme(OLD_FORM),
      colors: [...scheme(OLD_FORM).colors.slice(0, 8)].reverse(),
    };
    flipped.colors.push(...scheme(OLD_FORM).colors.slice(8));
    assert.equal(fromBase16(flipped).theme.scheme, 'light');
    assert.equal(fromBase16({ ...scheme(OLD_FORM), name: '' }).theme.name, 'Base16 scheme');
  });
});
