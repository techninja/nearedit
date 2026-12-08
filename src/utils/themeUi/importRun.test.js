import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { builtinTheme } from '#utils/theme/builtin/index.js';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { GRUVBOX_DARK_MEDIUM, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { themeImport } from './importState.js';
import { cancelImport, keepImported, startImport, tryFile, tryText } from './importRun.js';
import { loadThemes } from './library.js';
import { closeThemeMenu, openThemeMenu } from './menu.js';
import { themeMenu } from './menuState.js';
import { settled, testPage } from './testPage.js';

/** Studio as the app's own download gives it. */
const STUDIO_FILE = JSON.stringify(toDesignTokens(normalizeTheme(builtinTheme('studio'))));
const file = (name, text, size = text.length) => ({ name, size, text: async () => text });
const stores = (page) => page.server.calls.filter((call) => call.body?.store);

describe('looking at a file', () => {
  let page;
  afterEach(() => page.close());

  it('shows a Base16 scheme on the page before anything is kept', async () => {
    page = testPage();
    startImport();
    assert.equal(themeMenu.get().view, 'import');
    assert.equal(await tryFile(file('solarized-light.yaml', SOLARIZED_LIGHT)), true);
    const { step, answer, name, busy } = themeImport.get();
    assert.deepEqual([step, name, busy], ['try', 'Solarized Light', '']);
    assert.equal(answer.format, 'base16');
    assert.equal(answer.notes.length, 11);
    assert.equal(page.root.attrs['data-scheme'], 'light');
    assert.equal(page.root.props.get('--color-bg'), '#fdf6e3');
    assert.deepEqual(page.server.library, {}, 'nothing is stored');
    assert.equal(page.stored(), undefined);
    assert.equal(page.kept(), null);
  });

  it('puts the chosen theme back on cancel', async () => {
    page = testPage({ theme: 'midnight' });
    startImport();
    await tryText(GRUVBOX_DARK_MEDIUM);
    assert.equal(page.root.props.get('--color-bg'), '#282828');
    cancelImport();
    assert.equal(page.shown(), 'midnight');
    assert.deepEqual(page.root.custom(), []);
    assert.deepEqual([themeMenu.get().view, themeImport.get().step], ['list', 'pick']);
  });

  it('puts it back when the menu closes, and drops an answer that comes after', async () => {
    page = testPage();
    openThemeMenu();
    startImport();
    const reading = tryText(SOLARIZED_LIGHT);
    closeThemeMenu();
    assert.equal(await reading, false);
    assert.equal(page.shown(), 'studio');
    assert.equal(themeImport.get().answer, null);
  });

  it('says in plain words why a text is not a theme, and shows nothing', async () => {
    page = testPage();
    startImport();
    assert.equal(await tryText('just some words', 'notes.txt'), false);
    const { step, error, problems, busy } = themeImport.get();
    assert.deepEqual([step, busy, error], ['pick', '', 'This could not be read as a theme.']);
    assert.deepEqual(problems, ['The text is not a Base16 scheme: it has none of base00 … base0F']);
    assert.equal(page.shown(), 'studio');
    assert.equal(await tryText('   '), false);
    assert.match(themeImport.get().error, /nothing in it/);
    assert.equal(await tryFile(file('film.mov', 'x', 5e6)), false);
    assert.match(themeImport.get().error, /“film.mov” is too large to be a theme/);
  });

  it('takes its name from the file when the theme has none', async () => {
    page = testPage();
    const unnamed = JSON.stringify({
      ...JSON.parse(STUDIO_FILE),
      $extensions: { nearedit: { scheme: 'dark' } },
    });
    await tryFile(file('my-dark_theme.tokens.json', unnamed));
    assert.equal(themeImport.get().name, 'my dark theme');
    assert.equal(themeImport.get().answer.format, 'tokens');
  });
});

describe('keeping a file', () => {
  let page;
  afterEach(() => page.close());

  it('stores it under the id its name makes, chooses it and says so', async () => {
    page = testPage();
    await loadThemes();
    await tryText(GRUVBOX_DARK_MEDIUM, 'gruvbox.yaml');
    assert.equal(await keepImported(), true);
    await settled();
    assert.deepEqual(Object.keys(page.server.library), ['gruvbox-dark-medium']);
    assert.equal(page.shown(), 'gruvbox-dark-medium');
    assert.equal(page.stored(), 'gruvbox-dark-medium');
    assert.equal(page.kept().variables['--color-bg'], '#282828');
    assert.deepEqual(page.toasts(), ['“Gruvbox dark, medium” is in your library']);
    assert.deepEqual([themeMenu.get().view, themeImport.get().step], ['list', 'pick']);
    assert.ok(themeMenu.get().themes.some((theme) => theme.id === 'gruvbox-dark-medium'));
  });

  it('keeps it under the name the person gave', async () => {
    page = testPage();
    await tryText(SOLARIZED_LIGHT);
    themeImport.set({ name: ' Morning paper ' });
    assert.equal(await keepImported(), true);
    assert.deepEqual(Object.keys(page.server.library), ['morning-paper']);
    assert.equal(stores(page)[0].body.name, 'Morning paper');
  });

  it('asks before replacing a theme, and replaces only on yes', async () => {
    page = testPage({ library: { 'solarized-light': SOLARIZED_LIGHT } });
    await loadThemes();
    const before = page.server.library['solarized-light'];
    await tryText(SOLARIZED_LIGHT.replace('#fdf6e3', '#fff8e1'));
    const declined = keepImported();
    assert.equal(await page.answer(false), 'Replace “Solarized Light”?');
    assert.equal(await declined, false);
    assert.equal(page.server.library['solarized-light'], before);
    assert.deepEqual([themeImport.get().step, themeImport.get().busy], ['try', '']);
    assert.equal(page.root.props.get('--color-bg'), '#fff8e1', 'still being looked at');
    const replaced = keepImported();
    await page.answer(true);
    assert.equal(await replaced, true);
    assert.deepEqual(
      stores(page).map((call) => call.body.replace),
      [false, false, true],
    );
    assert.equal(page.kept().variables['--color-bg'], '#fff8e1');
  });

  it('will not keep a built-in theme’s file under its own name', async () => {
    page = testPage();
    assert.equal(await tryText(STUDIO_FILE, 'studio.tokens.json'), true, 'it can be looked at');
    assert.equal(themeImport.get().name, 'Studio');
    assert.equal(await keepImported(), false);
    assert.deepEqual(stores(page), [], 'the server was not asked to store it');
    themeImport.set({ name: 'Studio, warmer' });
    assert.equal(await keepImported(), true);
    assert.deepEqual(Object.keys(page.server.library), ['studio-warmer']);
  });

  it('says what stops a file from being kept, and keeps looking at it', async () => {
    page = testPage();
    const half = JSON.stringify({
      $extensions: { nearedit: { name: 'Half', scheme: 'dark' } },
      interface: { $type: 'color', bg: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
    });
    assert.equal(await tryText(half), true);
    assert.equal(await keepImported(), false);
    const { step, error, problems } = themeImport.get();
    assert.deepEqual([step, error], ['try', 'This could not be read as a theme.']);
    assert.equal(problems[0], 'Surface is missing — panels, bars, cards, dialogs and menus');
    assert.deepEqual(page.server.library, {});
    assert.equal(page.stored(), undefined);
  });
});
