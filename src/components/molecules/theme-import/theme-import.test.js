import { fixture, expect, waitUntil } from '@open-wc/testing';
import { builtinTheme } from '#utils/theme/builtin/index.js';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { GRUVBOX_DARK_MEDIUM, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { startImport } from '#utils/themeUi/importRun.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { loadThemes } from '#utils/themeUi/library.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { settled, startThemes } from '#utils/themeUi/testPage.js';
import './theme-import.js';

/** Studio as the app's own download gives it. */
const STUDIO_FILE = JSON.stringify(toDesignTokens(normalizeTheme(builtinTheme('studio'))));
const HALF = JSON.stringify({
  $extensions: { nearedit: { name: 'Half', scheme: 'dark' } },
  interface: { $type: 'color', bg: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
});
const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
const own = systemDark ? 'studio' : 'daylight';
const ground = () => getComputedStyle(document.documentElement).getPropertyValue('--color-bg');
const text = (el, selector) => el.querySelector(selector).textContent.replace(/\s+/g, ' ').trim();
const has = (el, selector) => el.querySelector(selector) !== null;
const stores = (page) => page.server.calls.filter((call) => call.body?.store).map((c) => c.body);

describe('theme-import', () => {
  let page;
  /** Mount the import as the menu shows it. */
  async function mounted(start) {
    page = startThemes(start);
    await loadThemes();
    startImport();
    const el = await fixture(`<theme-import></theme-import>`);
    await settled(40);
    return el;
  }
  /** Pick a file through the file input, and wait for the server's answer. */
  async function pick(el, name, content) {
    const input = el.querySelector('.theme-import-file');
    const files = new DataTransfer();
    files.items.add(new File([content], name));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitUntil(() => themeImport.get().busy === '' && themeImport.get().text === content);
    await settled(40);
  }
  /** Type into the name field. */
  async function rename(el, name) {
    const field = el.querySelector('.theme-import-name');
    field.value = name;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settled(40);
  }
  afterEach(() => page?.close());

  it('starts where a file is given: dropped, picked, or pasted', async () => {
    const el = await mounted();
    expect(text(el, '.theme-import-title')).to.equal('Import a theme');
    expect(text(el, '.theme-import-drop')).to.contain('Drop a theme file here');
    expect(document.activeElement.textContent.trim()).to.equal('Choose a file…');
    const input = el.querySelector('.theme-import-file');
    expect(input.accept).to.contain('.yaml').and.to.contain('.json');
    expect(input.hidden).to.equal(true);
    expect(el.querySelector('.theme-import-try').disabled).to.equal(true, 'nothing to try yet');
    expect(text(el, '.theme-import-hint')).to.contain('before anything is kept');
  });

  it('shows a good file on the page before anything is kept', async () => {
    const el = await mounted();
    await pick(el, 'gruvbox.yaml', GRUVBOX_DARK_MEDIUM);
    expect(ground()).to.equal('#282828');
    expect(document.documentElement.dataset.scheme).to.equal('dark');
    expect(el.querySelector('.theme-import-name').value).to.equal('Gruvbox dark, medium');
    expect(text(el, '.theme-import-what')).to.contain('Dark · Base16 scheme · gruvbox.yaml');
    expect(text(el, '.theme-import-live')).to.equal(
      'The whole page shows it now. Nothing is kept yet.',
    );
    expect(text(el, '.theme-import-naming')).to.equal(
      'It will be kept as gruvbox-dark-medium.tokens.json.',
    );
    expect(el.querySelector('theme-swatch').colors.bg).to.equal('#282828');
    expect(el.querySelector('.theme-import-keep').disabled).to.equal(false);
    expect(page.server.library).to.deep.equal({});
    expect(page.stored()).to.equal(undefined);
    expect(document.activeElement === el.querySelector('.theme-import-name')).to.equal(true);
  });

  it('says which colours were moved to stay readable, from what to what', async () => {
    const el = await mounted();
    await pick(el, 'solarized-light.yaml', SOLARIZED_LIGHT);
    expect(text(el, '.theme-import-notes summary')).to.equal(
      '11 colours were moved to stay readable',
    );
    const rows = [...el.querySelectorAll('.theme-import-moved li')];
    expect(rows.length).to.equal(11);
    expect(rows[0].textContent.replace(/\s+/g, ' ').trim()).to.equal(
      'Text #586e75 →became #4d6167',
    );
    const squares = [...rows[0].querySelectorAll('.theme-import-colour')];
    expect(squares.map((square) => square.style.background)).to.deep.equal([
      'rgb(88, 110, 117)',
      'rgb(77, 97, 103)',
    ]);
  });

  it('says in plain words why a text is not a theme, and leaves the page alone', async () => {
    const el = await mounted();
    const field = el.querySelector('.theme-import-text');
    field.value = 'these are just words';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settled(40);
    el.querySelector('.theme-import-try').click();
    await waitUntil(() => has(el, '[role="alert"]'));
    expect(text(el, '[role="alert"] strong')).to.equal('This could not be read as a theme.');
    expect(text(el, '[role="alert"] li')).to.equal(
      'The text is not a Base16 scheme: it has none of base00 … base0F',
    );
    expect(has(el, '.theme-import-keep')).to.equal(false, 'still on the first step');
    expect(page.shown()).to.equal(own);
    expect(el.querySelector('.theme-import-text').value).to.equal('these are just words');
  });

  it('looks at pasted text straight away', async () => {
    const el = await mounted();
    const field = el.querySelector('.theme-import-text');
    field.value = SOLARIZED_LIGHT;
    field.dispatchEvent(new Event('paste', { bubbles: true }));
    await waitUntil(() => has(el, '.theme-import-name'));
    expect(el.querySelector('.theme-import-name').value).to.equal('Solarized Light');
    expect(ground()).to.equal('#fdf6e3');
  });

  it('keeps it under the name given: stored, chosen, and said', async () => {
    const el = await mounted();
    await pick(el, 'solarized-light.yaml', SOLARIZED_LIGHT);
    await rename(el, 'Morning paper');
    expect(text(el, '.theme-import-naming')).to.equal(
      'It will be kept as morning-paper.tokens.json.',
    );
    el.querySelector('.theme-import-keep').click();
    await waitUntil(() => page.stored() === 'morning-paper');
    const [sent] = stores(page);
    expect([sent.name, sent.id, sent.replace]).to.deep.equal([
      'Morning paper',
      'morning-paper',
      false,
    ]);
    expect(Object.keys(page.server.library)).to.deep.equal(['morning-paper']);
    expect(page.shown()).to.equal('morning-paper');
    expect(page.kept().variables['--color-bg']).to.equal('#fdf6e3');
    expect(page.toasts()).to.deep.equal(['“Morning paper” is in your library']);
    expect(themeMenu.get().open).to.equal(false);
  });

  it('asks before replacing a theme that is in the library', async () => {
    const el = await mounted({ library: { 'solarized-light': SOLARIZED_LIGHT } });
    await pick(el, 'mine.yaml', SOLARIZED_LIGHT.replace('#fdf6e3', '#fff8e1'));
    expect(text(el, '.theme-import-naming')).to.contain(
      'Your library has “Solarized Light” under this name',
    );
    el.querySelector('.theme-import-keep').click();
    expect(await page.answer(false)).to.equal('Replace “Solarized Light”?');
    expect(stores(page).length).to.equal(1, 'asked once, refused with 409');
    expect(ground()).to.equal('#fff8e1', 'it is still being looked at');
    expect(page.stored()).to.equal(undefined);
    el.querySelector('.theme-import-keep').click();
    await page.answer(true);
    await waitUntil(() => page.stored() === 'solarized-light');
    expect(stores(page).map((sent) => sent.replace)).to.deep.equal([false, false, true]);
    expect(page.kept().variables['--color-bg']).to.equal('#fff8e1');
  });

  it('will not keep a file under the name of a built-in theme', async () => {
    const el = await mounted();
    await pick(el, 'studio.tokens.json', STUDIO_FILE);
    expect(text(el, '.theme-import-what')).to.contain(
      'Dark · Design Tokens file · studio.tokens.json',
    );
    expect(text(el, '.theme-import-naming')).to.equal(
      '“Studio” is a built-in theme. Give yours another name to keep it.',
    );
    expect(el.querySelector('.theme-import-name').getAttribute('aria-invalid')).to.equal('true');
    expect(el.querySelector('.theme-import-keep').disabled).to.equal(true);
    await rename(el, 'Studio, warmer');
    expect(el.querySelector('.theme-import-keep').disabled).to.equal(false);
    expect(el.querySelector('.theme-import-name').getAttribute('aria-invalid')).to.equal('false');
  });

  it('says what is missing in a file that cannot be kept', async () => {
    const el = await mounted();
    await pick(el, 'half.tokens.json', HALF);
    expect(text(el, '[role="alert"] strong')).to.equal('It cannot be kept as it is:');
    const missing = [...el.querySelectorAll('[role="alert"] li')].map((line) => line.textContent);
    expect(missing[0]).to.equal('Surface is missing — panels, bars, cards, dialogs and menus');
    expect(missing.length).to.equal(3);
    expect(el.querySelector('.theme-import-keep').disabled).to.equal(true);
  });

  it('puts the page back on Cancel, and goes back to the list', async () => {
    const el = await mounted({ theme: 'midnight' });
    await pick(el, 'gruvbox.yaml', GRUVBOX_DARK_MEDIUM);
    expect(ground()).to.equal('#282828');
    [...el.querySelectorAll('button')]
      .find((button) => button.textContent.trim() === 'Cancel')
      .click();
    await settled(40);
    expect(page.shown()).to.equal('midnight');
    expect(document.documentElement.style.getPropertyValue('--color-bg')).to.equal('');
    expect(themeMenu.get().view).to.equal('list');
    expect(page.server.library).to.deep.equal({});
  });
});
