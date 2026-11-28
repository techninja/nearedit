import { fixture, expect, waitUntil } from '@open-wc/testing';
import { builtinTheme } from '#utils/theme/builtin/index.js';
import { toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme } from '#utils/theme/model.js';
import { GRUVBOX_DARK_MEDIUM, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { startImport, tryText } from '#utils/themeUi/importRun.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { loadThemes } from '#utils/themeUi/library.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { settled, startThemes } from '#utils/themeUi/testPage.js';
import './theme-trial.js';

/** Studio as the app's own download gives it. */
const STUDIO_FILE = JSON.stringify(toDesignTokens(normalizeTheme(builtinTheme('studio'))));
const HALF = JSON.stringify({
  $extensions: { nearedit: { name: 'Half', scheme: 'dark' } },
  interface: { $type: 'color', bg: { $value: { colorSpace: 'srgb', components: [0, 0, 0] } } },
});
const FOG = JSON.stringify({
  $extensions: { nearedit: { name: 'Fog', scheme: 'light' } },
  interface: {
    $type: 'color',
    bg: { $value: { colorSpace: 'srgb', components: [0.9, 0.9, 0.9] } },
    surface: { $value: { colorSpace: 'srgb', components: [0.95, 0.95, 0.95] } },
    text: { $value: { colorSpace: 'srgb', components: [0.6, 0.6, 0.6] } },
    accent: { $value: { colorSpace: 'srgb', components: [0.1, 0.3, 0.7] } },
  },
});
const ground = () => getComputedStyle(document.documentElement).getPropertyValue('--color-bg');
const text = (el, selector) => el.querySelector(selector).textContent.replace(/\s+/g, ' ').trim();
const stores = (page) =>
  page.server.calls.filter((call) => call.body?.store).map((call) => call.body);

describe('theme-trial', () => {
  let page;
  /** A file was given: mount the second step as the menu shows it. */
  async function onTrial(content, fileName, start) {
    page = startThemes(start);
    await loadThemes();
    startImport();
    await tryText(content, fileName);
    const el = await fixture(`<theme-trial></theme-trial>`);
    await settled(40);
    return el;
  }
  /** Type into the name field. */
  async function rename(el, name) {
    const field = el.querySelector('.theme-trial-name');
    field.value = name;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settled(40);
  }
  const keep = (el) => el.querySelector('.theme-trial-keep');
  afterEach(() => page?.close());

  it('says what the file is while the page shows it, before anything is kept', async () => {
    const el = await onTrial(GRUVBOX_DARK_MEDIUM, 'gruvbox.yaml');
    expect(ground()).to.equal('#282828');
    expect(document.documentElement.dataset.scheme).to.equal('dark');
    expect(el.querySelector('.theme-trial-name').value).to.equal('Gruvbox dark, medium');
    expect(text(el, '.theme-trial-what')).to.contain('Dark · Base16 scheme · gruvbox.yaml');
    expect(text(el, '.theme-import-hint')).to.equal(
      'The whole page shows it now. Nothing is kept yet.',
    );
    expect(text(el, '.theme-trial-naming')).to.equal(
      'It will be kept as gruvbox-dark-medium.tokens.json.',
    );
    expect(el.querySelector('theme-swatch').colors.bg).to.equal('#282828');
    expect(el.querySelector('theme-swatch').size).to.equal('lg');
    expect(keep(el).disabled).to.equal(false);
    expect(page.server.library).to.deep.equal({});
    expect(page.stored() === undefined).to.equal(true);
    expect(document.activeElement === el.querySelector('.theme-trial-name')).to.equal(true);
  });

  it('says which colours were moved to stay readable, from what to what', async () => {
    const el = await onTrial(SOLARIZED_LIGHT, 'solarized-light.yaml');
    expect(text(el, '.theme-trial-notes summary')).to.equal(
      '11 colours were moved to stay readable',
    );
    const rows = [...el.querySelectorAll('.theme-trial-moved li')];
    expect(rows.length).to.equal(11);
    expect(rows[0].textContent.replace(/\s+/g, ' ').trim()).to.equal(
      'Text #586e75 →became #4d6167',
    );
    const squares = [...rows[0].querySelectorAll('.theme-trial-colour')];
    expect(squares.map((square) => square.style.background)).to.deep.equal([
      'rgb(88, 110, 117)',
      'rgb(77, 97, 103)',
    ]);
  });

  it('says what is worth knowing about a theme that reads poorly, and still keeps it', async () => {
    const el = await onTrial(FOG, 'fog.tokens.json');
    expect(text(el, '.theme-trial-what')).to.contain(
      'Light · Design Tokens file · fog.tokens.json',
    );
    const worth = [...el.querySelectorAll('.theme-trial-notes')].at(-1);
    expect(worth.querySelector('summary').textContent.trim()).to.match(
      /^\d+ things worth knowing$/,
    );
    expect(worth.querySelector('li').textContent).to.equal(
      'Text may be hard to read on ground, surface, quiet fill, strong fill and ruler: 2.28:1 at worst, 4.5:1 is wanted',
    );
    expect(keep(el).disabled).to.equal(false, 'a warning does not stop it');
  });

  it('keeps it under the name given: stored, chosen, and said', async () => {
    const el = await onTrial(SOLARIZED_LIGHT, 'solarized-light.yaml');
    await rename(el, 'Morning paper');
    expect(text(el, '.theme-trial-naming')).to.equal(
      'It will be kept as morning-paper.tokens.json.',
    );
    expect(text(el, '.theme-trial-what strong')).to.equal('Morning paper');
    keep(el).click();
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

  it('keeps it on Enter in the name field', async () => {
    const el = await onTrial(GRUVBOX_DARK_MEDIUM);
    el.querySelector('.theme-trial-name').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await waitUntil(() => page.stored() === 'gruvbox-dark-medium');
  });

  it('asks before replacing a theme that is in the library', async () => {
    const changed = SOLARIZED_LIGHT.replace('#fdf6e3', '#fff8e1');
    const el = await onTrial(changed, 'mine.yaml', {
      library: { 'solarized-light': SOLARIZED_LIGHT },
    });
    expect(text(el, '.theme-trial-naming')).to.contain(
      'Your library has “Solarized Light” under this name',
    );
    keep(el).focus();
    keep(el).click();
    await settled(40);
    expect(themeImport.get().busy).to.equal('Keeping…');
    expect(document.activeElement === keep(el)).to.equal(
      true,
      'the button keeps the focus while the question is asked: it is not switched off',
    );
    expect(await page.answer(false)).to.equal('Replace “Solarized Light”?');
    expect(stores(page).length).to.equal(1, 'asked once, refused with 409');
    expect(ground()).to.equal('#fff8e1', 'it is still being looked at');
    expect(page.stored() === undefined).to.equal(true);
    keep(el).click();
    await page.answer(true);
    await waitUntil(() => page.stored() === 'solarized-light');
    expect(stores(page).map((sent) => sent.replace)).to.deep.equal([false, false, true]);
    expect(page.kept().variables['--color-bg']).to.equal('#fff8e1');
  });

  it('will not keep a file under the name of a built-in theme', async () => {
    const el = await onTrial(STUDIO_FILE, 'studio.tokens.json');
    expect(text(el, '.theme-trial-naming')).to.equal(
      '“Studio” is a built-in theme. Give yours another name to keep it.',
    );
    expect(el.querySelector('.theme-trial-name').getAttribute('aria-invalid')).to.equal('true');
    expect(keep(el).disabled).to.equal(true);
    await rename(el, 'Studio, warmer');
    expect(keep(el).disabled).to.equal(false);
    expect(el.querySelector('.theme-trial-name').getAttribute('aria-invalid')).to.equal('false');
    await rename(el, '   ');
    expect(text(el, '.theme-trial-naming')).to.equal('Give the theme a name to keep it.');
    expect(keep(el).disabled).to.equal(true);
  });

  it('says what is missing in a file that cannot be kept', async () => {
    const el = await onTrial(HALF, 'half.tokens.json');
    expect(text(el, '[role="alert"] strong')).to.equal('It cannot be kept as it is:');
    const missing = [...el.querySelectorAll('[role="alert"] li')].map((line) => line.textContent);
    expect(missing[0]).to.equal('Surface is missing — panels, bars, cards, dialogs and menus');
    expect(missing.length).to.equal(3);
    expect(keep(el).disabled).to.equal(true);
  });

  it('puts the page back on Cancel, and goes back to the list', async () => {
    const el = await onTrial(GRUVBOX_DARK_MEDIUM, 'gruvbox.yaml', { theme: 'midnight' });
    expect(ground()).to.equal('#282828');
    [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cancel').click();
    await settled(40);
    expect(page.shown()).to.equal('midnight');
    expect(document.documentElement.style.getPropertyValue('--color-bg')).to.equal('');
    expect(themeMenu.get().view).to.equal('list');
    expect(page.server.library).to.deep.equal({});
  });
});
