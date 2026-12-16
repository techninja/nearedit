import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { STORED } from '#utils/theme/preference.js';
import { fakeMatchMedia, fakeRoot, fakeStorage } from '#utils/theme/testPage.js';
import { APP_STATE_KEY } from '#store/AppState.js';
import { forgetKept, keepTheme, keptTheme } from '#utils/theme/page/kept.js';
import {
  applyTheme,
  forgetTheme,
  onSystemThemeChange,
  onThemeChange,
  previewTheme,
  resolveTheme,
  systemLook,
  toggledPreference,
} from './theme.js';

const LIGHT = { dark: false, contrast: false };
const DARK = { dark: true, contrast: false };
const MORE = { dark: false, contrast: true };
const MINE = { id: 'mine', scheme: 'light', variables: { '--color-bg': '#fdf6e3' } };
const shown = (preference, system, kept = {}) => resolveTheme(preference, system, kept).id;
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('resolveTheme', () => {
  it('follows the system while nothing is chosen: Daylight, Studio, High contrast', () => {
    for (const none of ['system', '', undefined, null]) {
      assert.equal(shown(none, LIGHT), 'daylight');
      assert.equal(shown(none, DARK), 'studio');
      assert.equal(shown(none, MORE), 'contrast');
      assert.equal(shown(none, { dark: true, contrast: true }), 'contrast');
    }
    assert.deepEqual(resolveTheme('system', DARK, {}), {
      id: 'studio',
      scheme: 'dark',
      variables: null,
    });
  });

  it('reads the light and dark of older versions as Daylight and Studio', () => {
    assert.equal(shown('light', DARK), 'daylight');
    assert.equal(shown('dark', LIGHT), 'studio');
    assert.equal(shown('dark', MORE), 'studio', 'a choice wins over the system');
  });

  it('shows a chosen theme whatever the system asks for', () => {
    for (const id of ['studio', 'daylight', 'midnight', 'paper', 'contrast']) {
      for (const system of [LIGHT, DARK, MORE]) assert.equal(shown(id, system), id);
    }
    assert.deepEqual(resolveTheme('mine', DARK, MINE), MINE);
  });

  it('lets the system stand in for a theme it cannot show yet', () => {
    assert.equal(shown('mine', DARK), 'studio');
    assert.equal(shown('mine', LIGHT, { ...MINE, id: 'other' }), 'daylight');
    assert.equal(shown('constructor', DARK), 'studio');
    assert.equal(shown('mine', LIGHT, { id: 'mine', scheme: 'sepia', variables: {} }), 'daylight');
  });

  it('is kept under the key the app state uses', () => {
    assert.equal(STORED.state, APP_STATE_KEY);
  });
});

describe('toggledPreference', () => {
  it('pins the system theme of the other scheme', () => {
    assert.equal(toggledPreference('system', DARK), 'daylight');
    assert.equal(toggledPreference('system', LIGHT), 'studio');
    assert.equal(toggledPreference('midnight', DARK), 'daylight');
    assert.equal(toggledPreference('paper', LIGHT), 'studio');
  });

  it('returns to "system" when the choice is what the system gives anyway', () => {
    assert.equal(toggledPreference('daylight', DARK), 'system');
    assert.equal(toggledPreference('studio', LIGHT), 'system');
    assert.equal(toggledPreference('light', DARK), 'system');
    assert.equal(toggledPreference('paper', DARK), 'system');
    assert.equal(toggledPreference('daylight', MORE), 'system', 'back to High contrast');
  });

  it('always changes the scheme that is showing', () => {
    for (const preference of [
      'system',
      'light',
      'dark',
      'studio',
      'daylight',
      'midnight',
      'paper',
      'contrast',
    ]) {
      for (const system of [LIGHT, DARK, MORE]) {
        const before = resolveTheme(preference, system, {}).scheme;
        const after = resolveTheme(toggledPreference(preference, system), system, {}).scheme;
        assert.notEqual(after, before, `${preference} with ${JSON.stringify(system)}`);
      }
    }
  });
});

describe('applyTheme', () => {
  it('resolves without a page (Node)', () => {
    assert.equal(applyTheme('midnight'), 'midnight');
    assert.equal(applyTheme('dark'), 'studio');
    assert.deepEqual(systemLook(), LIGHT);
    onSystemThemeChange(() => {})();
  });
});

describe('applyTheme on a page', () => {
  let root;
  let requests;
  let library;
  const changes = [];
  let stop;

  beforeEach(() => {
    root = fakeRoot();
    requests = [];
    library = { mine: { ...MINE, name: 'Mine' } };
    globalThis.document = /** @type {any} */ ({ documentElement: root });
    globalThis.localStorage = /** @type {any} */ (fakeStorage());
    globalThis.matchMedia = /** @type {any} */ (fakeMatchMedia(DARK));
    globalThis.fetch = /** @type {any} */ (
      async (url) => {
        requests.push(url);
        const found = library[decodeURIComponent(url.split('/').pop())];
        const body = found || { error: 'Theme not found' };
        return {
          ok: Boolean(found),
          status: found ? 200 : 404,
          text: async () => JSON.stringify(body),
        };
      }
    );
    changes.length = 0;
    stop = onThemeChange((theme) => changes.push(theme.id));
    forgetKept('mine');
    forgetKept('gone');
  });
  afterEach(() => {
    stop();
    previewTheme(null);
    for (const name of ['document', 'localStorage', 'matchMedia', 'fetch']) delete globalThis[name];
  });

  it('puts the id and the scheme on the root element', () => {
    assert.equal(applyTheme('paper'), 'paper');
    assert.deepEqual(root.attrs, { 'data-theme': 'paper', 'data-scheme': 'light' });
    assert.equal(applyTheme('system'), 'studio');
    assert.deepEqual(root.attrs, { 'data-theme': 'studio', 'data-scheme': 'dark' });
    assert.deepEqual(root.custom(), []);
    assert.equal(root.props.get('color-scheme'), 'dark');
    assert.deepEqual(requests, [], 'a built-in theme asks the server nothing');
    assert.deepEqual(changes, ['paper', 'studio']);
    applyTheme('system');
    assert.deepEqual(changes, ['paper', 'studio'], 'the same theme again changes nothing');
  });

  it('reads a library theme once, paints it when it arrives, and keeps it', async () => {
    assert.equal(applyTheme('mine'), 'studio', 'the system theme stands in');
    await settled();
    assert.deepEqual(root.attrs, { 'data-theme': 'mine', 'data-scheme': 'light' });
    assert.deepEqual(root.custom(), [['--color-bg', '#fdf6e3']]);
    assert.deepEqual(keptTheme(), MINE);
    assert.deepEqual(JSON.parse(globalThis.localStorage.getItem(STORED.theme)), MINE);
    assert.equal(applyTheme('mine'), 'mine');
    await settled();
    assert.deepEqual(requests, ['/api/themes/mine']);
    assert.equal(applyTheme('midnight'), 'midnight');
    assert.deepEqual(root.custom(), [], 'its custom properties leave with it');
  });

  it('paints a theme the picker kept without asking the server again', async () => {
    keepTheme({ ...MINE, variables: { '--color-bg': '#101820' }, scheme: 'dark' });
    assert.equal(applyTheme('mine'), 'mine');
    await settled();
    assert.deepEqual(requests, []);
    assert.deepEqual(root.custom(), [['--color-bg', '#101820']]);
  });

  it('forgets a theme that is gone and follows the system', async () => {
    keepTheme({ id: 'gone', scheme: 'light', variables: { '--color-bg': '#ffffff' } });
    forgetTheme('gone');
    assert.equal(applyTheme('gone'), 'studio');
    await settled();
    assert.deepEqual(requests, ['/api/themes/gone']);
    assert.deepEqual(keptTheme(), {});
    assert.deepEqual(root.attrs, { 'data-theme': 'studio', 'data-scheme': 'dark' });
  });

  it('shows a theme for a moment and goes back to the preference', () => {
    applyTheme('studio');
    previewTheme({ id: 'solarized', scheme: 'light', variables: { '--color-bg': '#fdf6e3' } });
    assert.deepEqual(root.attrs, { 'data-theme': 'solarized', 'data-scheme': 'light' });
    assert.equal(root.props.get('--color-bg'), '#fdf6e3');
    previewTheme({ id: 'paper', scheme: 'light', variables: { '--color-bg': '#000000' } });
    assert.deepEqual(root.custom(), [], 'a built-in theme is shown by its stylesheet');
    previewTheme(null);
    assert.deepEqual(root.attrs, { 'data-theme': 'studio', 'data-scheme': 'dark' });
    assert.deepEqual(keptTheme(), {}, 'a preview is not kept');
  });
});
