import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { CATPPUCCIN_MOCHA, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { checkChosen, loadThemes, removeLibraryTheme } from './library.js';
import { closeThemeMenu, openThemeMenu } from './menu.js';
import { themeMenu } from './menuState.js';
import { settled, testPage } from './testPage.js';
import { chooseTheme, preference, tryTheme } from './tryOn.js';

const LIBRARY = { 'catppuccin-mocha': CATPPUCCIN_MOCHA, 'solarized-light': SOLARIZED_LIGHT };
const asked = (page, path) => page.server.calls.filter((call) => call.path === path).length;

describe('trying a theme', () => {
  let page;
  afterEach(() => page.close());

  it('shows a built-in theme on the page at once and stores nothing', () => {
    page = testPage();
    assert.equal(page.shown(), 'studio');
    tryTheme('paper');
    assert.equal(page.shown(), 'paper');
    assert.equal(page.root.attrs['data-scheme'], 'light');
    assert.equal(themeMenu.get().active, 'paper');
    assert.equal(page.stored(), undefined);
    tryTheme('');
    assert.equal(page.shown(), 'studio', 'leaving puts the real one back');
    assert.deepEqual(page.server.calls, [], 'the server was not asked');
  });

  it('reads a theme of the library once and paints its own colours', async () => {
    page = testPage({ library: LIBRARY });
    tryTheme('solarized-light');
    assert.equal(page.shown(), 'studio', 'what shows stays until it is read');
    await settled();
    assert.equal(page.shown(), 'solarized-light');
    assert.equal(page.root.props.get('--color-bg'), '#fdf6e3');
    tryTheme('midnight');
    tryTheme('solarized-light');
    await settled();
    assert.equal(page.shown(), 'solarized-light');
    assert.equal(asked(page, '/api/themes/solarized-light'), 1);
    assert.deepEqual(page.kept(), null, 'trying keeps nothing in the browser');
  });

  it('drops an answer that arrives after the pointer has moved on', async () => {
    page = testPage({ library: LIBRARY });
    tryTheme('solarized-light');
    tryTheme('midnight');
    await settled();
    assert.equal(page.shown(), 'midnight');
    tryTheme('catppuccin-mocha');
    tryTheme('');
    await settled();
    assert.equal(page.shown(), 'studio');
  });

  it('shows what the system gives for the entry that follows it', () => {
    page = testPage({ theme: 'paper', dark: true });
    tryTheme('system');
    assert.equal(page.shown(), 'studio');
    tryTheme('paper');
    assert.equal(page.shown(), 'paper', 'the chosen entry shows the page as it is');
  });

  it('says so when a theme cannot be shown', async () => {
    page = testPage({ theme: 'midnight' });
    tryTheme('not-there');
    await settled();
    assert.equal(page.shown(), 'midnight');
    assert.match(themeMenu.get().said, /could not be shown/);
  });
});

describe('choosing', () => {
  let page;
  afterEach(() => page.close());

  it('stores a built-in theme and ends the trying', async () => {
    page = testPage();
    tryTheme('midnight');
    assert.equal(await chooseTheme('midnight'), true);
    await settled();
    assert.equal(page.shown(), 'midnight');
    assert.equal(page.stored(), 'midnight');
    assert.equal(preference(), 'midnight');
    assert.equal(themeMenu.get().active, '');
    tryTheme('');
    assert.equal(page.shown(), 'midnight', 'it is the real one now');
  });

  it('keeps a theme of the library in the browser for the next load', async () => {
    page = testPage({ library: LIBRARY });
    assert.equal(await chooseTheme('catppuccin-mocha'), true);
    await settled();
    assert.equal(page.shown(), 'catppuccin-mocha');
    assert.equal(page.stored(), 'catppuccin-mocha');
    assert.equal(page.kept().id, 'catppuccin-mocha');
    assert.equal(page.kept().variables['--color-bg'], '#1e1e2e');
    assert.equal(asked(page, '/api/themes/catppuccin-mocha'), 1, 'read once, not again to paint');
  });

  it('follows the system again', async () => {
    page = testPage({ theme: 'paper', dark: true });
    assert.equal(page.shown(), 'paper');
    await chooseTheme('system');
    await settled();
    assert.equal(page.shown(), 'studio');
    assert.equal(page.stored(), 'system');
  });

  it('does not choose a theme that is gone, and says so', async () => {
    page = testPage({ theme: 'midnight' });
    assert.equal(await chooseTheme('not-there'), false);
    await settled();
    assert.equal(page.stored(), 'midnight');
    assert.match(themeMenu.get().said, /no longer in the library/);
  });
});

describe('the library', () => {
  let page;
  afterEach(() => page.close());

  it('reads the list when the menu opens, and again the next time', async () => {
    page = testPage({ library: LIBRARY });
    openThemeMenu();
    assert.equal(themeMenu.get().list, 'loading');
    await settled();
    const { themes, list, open } = themeMenu.get();
    assert.deepEqual([list, open, themes.length], ['ready', true, 7]);
    assert.deepEqual(
      themes.slice(5).map((theme) => theme.name),
      ['Catppuccin Mocha', 'Solarized Light'],
    );
    closeThemeMenu();
    openThemeMenu();
    await settled();
    assert.equal(asked(page, '/api/themes'), 2);
  });

  it('says why when the list cannot be read, and closing ends what was tried', async () => {
    page = testPage({ down: true });
    openThemeMenu();
    await settled();
    assert.deepEqual([themeMenu.get().list, themeMenu.get().error], ['failed', 'No library']);
    tryTheme('paper');
    closeThemeMenu();
    assert.equal(page.shown(), 'studio');
    assert.equal(themeMenu.get().open, false);
  });

  it('removes a theme after asking, and not when the answer is no', async () => {
    page = testPage({ library: LIBRARY });
    await loadThemes();
    const no = removeLibraryTheme('solarized-light');
    assert.equal(await page.answer(false), 'Remove “Solarized Light” from the library?');
    assert.equal(await no, false);
    assert.ok(page.server.library['solarized-light']);
    const yes = removeLibraryTheme('solarized-light');
    await page.answer(true);
    assert.equal(await yes, true);
    assert.equal(page.server.library['solarized-light'], undefined);
    assert.deepEqual(
      themeMenu
        .get()
        .themes.slice(5)
        .map((theme) => theme.id),
      ['catppuccin-mocha'],
    );
    assert.equal(themeMenu.get().said, 'Removed “Solarized Light”.');
  });

  it('follows the system again when the removed theme was the chosen one', async () => {
    page = testPage({ library: LIBRARY, dark: false });
    await loadThemes();
    await chooseTheme('catppuccin-mocha');
    await settled();
    const removing = removeLibraryTheme('catppuccin-mocha');
    await page.answer(true);
    await removing;
    await settled();
    assert.equal(page.shown(), 'daylight');
    assert.equal(page.stored(), 'system');
    assert.deepEqual(page.kept(), {});
    assert.match(themeMenu.get().said, /follows the system again/);
  });

  it('falls back and says so when the chosen theme was deleted elsewhere', async () => {
    page = testPage({ library: LIBRARY });
    await chooseTheme('solarized-light');
    await settled();
    delete page.server.library['solarized-light'];
    await loadThemes();
    await settled();
    assert.equal(page.shown(), 'studio');
    assert.equal(page.stored(), 'system');
    assert.deepEqual(page.toasts(), ['The theme “solarized-light” is no longer in the library']);
    assert.match(themeMenu.get().said, /follows the system again — Studio right now/);
  });

  it('looks for a chosen library theme once a page load', async () => {
    page = testPage({ library: LIBRARY, theme: 'catppuccin-mocha' });
    await checkChosen();
    await checkChosen();
    assert.equal(page.stored(), 'catppuccin-mocha');
    assert.deepEqual(page.toasts(), []);
    page.close();
    page = testPage({ theme: 'deleted-by-hand', dark: false });
    await checkChosen();
    await settled();
    assert.equal(page.stored(), 'system');
    assert.equal(page.shown(), 'daylight');
    assert.deepEqual(page.toasts(), ['The theme “deleted-by-hand” is no longer in the library']);
  });
});
