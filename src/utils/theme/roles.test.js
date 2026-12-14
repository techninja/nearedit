import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contrastRatio, luminance } from '#utils/brand/color.js';
import { cleanColor, hovered, inkFor, mix, neutral, readable, translucent } from './color.js';
import { DERIVED } from './derived.js';
import {
  REQUIRED_ROLES,
  ROLES,
  ROLE_GROUPS,
  completeRoles,
  groupOf,
  roleAt,
  roleOf,
} from './roles.js';
import { CLIP_ROLE_IDS } from './rolesTimeline.js';
import { THEME_TOKENS, themeRule, themeVariables } from './variables.js';

/** Every colour and shadow property the stylesheets used before themes were files. */
const OLD_NAMES = [
  ...['primary', 'primary-hover', 'success', 'success-hover', 'warning', 'warning-hover'],
  ...['danger', 'danger-hover', 'info', 'info-hover', 'text', 'text-muted', 'text-inverse'],
  ...['bg', 'surface', 'border', 'surface-2', 'surface-3', 'overlay', 'focus'],
  ...['timeline-bg', 'timeline-ruler', 'timeline-lane', 'timeline-lane-alt', 'timeline-grid'],
  ...['clip-video', 'clip-audio', 'clip-image', 'clip-title', 'clip-generator', 'clip-web'],
  ...['clip-music', 'clip-element', 'clip-placeholder', 'clip-text', 'playhead', 'cursor'],
  ...['selection', 'snap', 'marker', 'loop'],
].map((name) => `--color-${name}`);
const FOUR = { bg: '#161616', surface: '#212121', text: '#e8e8e8', accent: '#4a8df8' };

describe('colour arithmetic', () => {
  it('cleans a colour to lower-case #rrggbb and refuses anything else', () => {
    assert.equal(cleanColor('#ABC'), '#aabbcc');
    assert.equal(cleanColor(' #3B82F6 '), '#3b82f6');
    for (const bad of ['#12345', '#11223344', 'red', 'rgb(0 0 0)', 7, null, '']) {
      assert.equal(cleanColor(bad), '', String(bad));
    }
  });

  it('mixes, steps and sees through', () => {
    assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
    assert.equal(mix('#102030', '#405060', 0), '#102030');
    assert.ok(luminance(hovered('#3b82f6', 'dark')) > luminance('#3b82f6'), 'lighter when dark');
    assert.ok(luminance(hovered('#2563eb', 'light')) < luminance('#2563eb'), 'darker when light');
    assert.equal(translucent('#2563eb', 20), 'rgb(37 99 235 / 20%)');
  });

  it('finds the grey as bright as a colour', () => {
    const grey = neutral('#1e1e2e');
    assert.match(grey, /^#([0-9a-f]{2})\1\1$/);
    assert.ok(Math.abs(luminance(grey) - luminance('#1e1e2e')) < 0.003);
  });

  it('moves a colour until it reads, keeping it when it does already', () => {
    assert.equal(readable('#e8e8e8', ['#161616'], 4.5), '#e8e8e8');
    const moved = readable('#268bd2', ['#fdf6e3', '#eee8d5'], 4.5);
    assert.notEqual(moved, '#268bd2');
    assert.ok(contrastRatio(moved, '#eee8d5') >= 4.5);
    assert.ok(luminance(moved) < luminance('#268bd2'), 'towards black on a light ground');
    assert.equal(
      readable('#777777', ['#000000', '#ffffff'], 7),
      '#ffffff',
      'nothing reads on both',
    );
  });

  it('chooses the ink that reads on every ground', () => {
    assert.equal(inkFor(['#3b82f6', '#10b981', '#f59e0b'], ['#ffffff', '#111111']), '#111111');
    assert.equal(inkFor(['#2f6fdb', '#0b8562', '#a16207'], ['#ffffff', '#111111']), '#ffffff');
  });
});

describe('roles', () => {
  it('are about 35, each with a place in a file and a custom property of its own', () => {
    assert.equal(ROLES.length, 36);
    for (const key of ['id', 'path', 'token']) {
      assert.equal(new Set(ROLES.map((role) => role[key])).size, ROLES.length, key);
    }
    for (const role of ROLES) {
      assert.ok(role.label && role.description, role.id);
      assert.match(role.path, /^(interface|status|timeline|clip)\.[a-zA-Z0-9]+$/);
      assert.ok(
        ROLE_GROUPS.some((group) => group.id === groupOf(role)),
        role.path,
      );
      assert.equal(roleOf(role.id), role);
      assert.equal(roleAt(role.path), role);
      assert.ok(role.required || role.rule, `${role.id} is required or has a rule`);
    }
    assert.deepEqual(REQUIRED_ROLES, ['bg', 'surface', 'text', 'accent']);
    assert.equal(CLIP_ROLE_IDS.length, 10);
  });

  it('keep every property name the stylesheets already use', () => {
    const missing = [...OLD_NAMES, '--shadow-sm', '--shadow-md'].filter(
      (name) => !THEME_TOKENS.includes(name),
    );
    assert.deepEqual(missing, []);
  });

  it('make a whole theme of four colours', () => {
    const roles = completeRoles(FOUR, 'dark');
    assert.deepEqual(
      Object.keys(roles),
      ROLES.map((role) => role.id),
    );
    for (const [id, color] of Object.entries(roles)) assert.match(color, /^#[0-9a-f]{6}$/, id);
    assert.equal(roles.bg, '#161616');
    assert.equal(roles.surface2, mix('#212121', '#161616', 0.5));
    assert.equal(roles.onAccent, '#000000');
    assert.equal(roles.cursor, roles.text);
    assert.equal(roles.ruler, roles.surface2);
    assert.equal(roles.clipVideo, '#3b82f6', "the logo's blue");
    assert.equal(roles.clipAudio, '#10b981');
    assert.equal(roles.clipImage, '#f59e0b');
    assert.equal(roles.playhead, '#ef4444');
    assert.equal(roles.clipText, '#111111', 'dark labels on the bright clips');
    assert.ok(contrastRatio(roles.muted, roles.surface) >= 4.5);
    assert.ok(luminance(roles.timeline) < luminance(roles.bg), 'the well is darker');
  });

  it('follow the scheme: a light theme of four colours', () => {
    const light = { bg: '#f4f4f4', surface: '#ffffff', text: '#1a1a1a', accent: '#2563eb' };
    const roles = completeRoles(light, 'light');
    assert.equal(roles.onAccent, '#ffffff');
    assert.ok(luminance(roles.timeline) < luminance(roles.bg));
    assert.ok(contrastRatio(roles.danger, roles.surface) >= 4.5);
    assert.ok(contrastRatio(roles.warning, roles.bg) >= 4.5);
    assert.notEqual(roles.danger, completeRoles(FOUR, 'dark').danger);
  });

  it('take what a theme gives and count anything else as left out', () => {
    const roles = completeRoles(
      { ...FOUR, muted: '#ABCDEF', border: 'nope', nonsense: '#fff' },
      'dark',
    );
    assert.equal(roles.muted, '#abcdef');
    assert.equal(roles.border, mix('#212121', '#e8e8e8', 0.16));
    assert.equal('nonsense' in roles, false);
    assert.equal(completeRoles({}, 'light').bg, '#f4f4f4', 'a stand-in for what is required');
  });
});

describe('derived values and the page', () => {
  const dark = { roles: completeRoles(FOUR, 'dark'), scheme: /** @type {const} */ ('dark') };

  it('gives every custom property, roles first', () => {
    const variables = themeVariables(dark);
    assert.deepEqual(Object.keys(variables), [...THEME_TOKENS]);
    assert.equal(THEME_TOKENS.length, ROLES.length + DERIVED.length);
    assert.equal(variables['--color-primary'], '#4a8df8');
    assert.equal(variables['--color-primary-hover'], hovered('#4a8df8', 'dark'));
    assert.equal(variables['--color-loop'], translucent(dark.roles.focus, 20));
    assert.match(variables['--color-overlay'], /^rgb\(\d+ \d+ \d+ \/ 65%\)$/);
    assert.equal(variables['--shadow-md'], '0 4px 6px rgb(0 0 0 / 40%)');
    for (const derived of DERIVED) assert.ok(derived.label && derived.rule, derived.token);
  });

  it('turns the badge pill with the ink of the clip labels', () => {
    assert.equal(themeVariables(dark)['--color-clip-shade'], 'rgb(255 255 255 / 65%)');
    assert.equal(themeVariables(dark)['--color-clip-text-inverse'], '#ffffff');
    const white = { ...dark, roles: { ...dark.roles, clipText: '#ffffff' } };
    assert.equal(themeVariables(white)['--color-clip-shade'], 'rgb(0 0 0 / 55%)');
    assert.equal(themeVariables(white)['--color-clip-text-inverse'], '#000000');
  });

  it('writes a rule as the stylesheets are written', () => {
    const rule = themeRule(
      { '--color-bg': '#ffffff', '--color-text': '#1c1b19' },
      "[data-theme='x']",
    );
    assert.equal(rule, "[data-theme='x'] {\n  --color-bg: #fff;\n  --color-text: #1c1b19;\n}\n");
  });
});
