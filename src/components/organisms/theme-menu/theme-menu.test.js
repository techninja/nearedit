import { fixture, expect, waitUntil } from '@open-wc/testing';
import { CATPPUCCIN_MOCHA, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { closeThemeMenu, openThemeMenu } from '#utils/themeUi/menu.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { settled, startThemes } from '#utils/themeUi/testPage.js';
import { runCommand } from '#utils/commands/registry.js';
import { shortcutLabels } from '#utils/keyboard/index.js';
import '#organisms/app-editor-bar/index.js';
import './theme-menu.js';

const LIBRARY = { 'catppuccin-mocha': CATPPUCCIN_MOCHA, 'solarized-light': SOLARIZED_LIGHT };
const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
/** What the system gives, and a built-in theme of the other scheme. */
const [own, ownName, other] = systemDark
  ? ['studio', 'Studio', 'paper']
  : ['daylight', 'Daylight', 'midnight'];
const press = (key, more = {}) =>
  document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }),
  );
const option = (el, id) => el.querySelector(`[data-entry="${id}"] [role="radio"]`);
const entries = (el) => [...el.querySelectorAll('[data-entry]')].map((row) => row.dataset.entry);
const focused = () => document.activeElement.closest('[data-entry]')?.dataset.entry;
// Elements are compared as booleans: chai walks a whole element to describe a failure.
const has = (el, selector) => el.querySelector(selector) !== null;
const focusIsOn = (el, selector) => document.activeElement === el.querySelector(selector);

describe('theme-menu', () => {
  let page;
  /** Mount the menu and open it by its button. */
  async function opened(start) {
    page = startThemes(start);
    const el = await fixture(`<theme-menu></theme-menu>`);
    // As a person does: the button has the focus when it is pressed.
    el.querySelector('.theme-menu-button').focus();
    el.querySelector('.theme-menu-button').click();
    await waitUntil(() => themeMenu.get().list !== 'loading' && el.querySelector('[role="radio"]'));
    await settled(40);
    return el;
  }
  afterEach(() => page?.close());

  it('says on its button what is chosen', async () => {
    page = startThemes();
    const el = await fixture(`<theme-menu shortcut="Alt+Shift+T"></theme-menu>`);
    const button = el.querySelector('.theme-menu-button');
    expect(button.getAttribute('aria-label')).to.equal(`Theme: follows the system (${ownName})`);
    expect(button.title).to.equal(`Theme: follows the system (${ownName}) (Alt+Shift+T)`);
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(has(el, '.theme-menu-panel')).to.equal(false);
  });

  it('lists following the system and every theme, by its colours, the chosen one marked', async () => {
    const el = await opened({ library: LIBRARY, theme: 'midnight' });
    expect(entries(el)).to.deep.equal([
      ...['system', 'studio', 'daylight', 'midnight', 'paper', 'contrast'],
      ...['catppuccin-mocha', 'solarized-light'],
    ]);
    expect(option(el, 'system').textContent).to.contain('Follow the system');
    expect(option(el, 'system').textContent).to.contain(`${ownName} now`);
    const checked = [...el.querySelectorAll('[aria-checked="true"]')];
    expect(checked.map((radio) => radio.closest('[data-entry]').dataset.entry)).to.deep.equal([
      'midnight',
    ]);
    expect(focused()).to.equal('midnight', 'the focus starts on the chosen theme');
    expect(el.querySelector('[data-entry="solarized-light"] theme-swatch').colors.bg).to.equal(
      '#fdf6e3',
    );
    expect(el.querySelector('.theme-menu-button').getAttribute('aria-label')).to.equal(
      'Theme: Midnight',
    );
    expect(el.querySelector('[role="radiogroup"]').getAttribute('aria-label')).to.equal('Theme');
    expect(page.shown()).to.equal('midnight', 'opening changes nothing on the page');
  });

  it('tries a theme on the page while the keyboard is on it, and puts the real one back', async () => {
    const el = await opened({ theme: other });
    option(el, own).focus();
    expect(page.shown()).to.equal(own);
    press('End');
    expect(focused()).to.equal('contrast');
    expect(page.shown()).to.equal('contrast');
    press('ArrowDown');
    expect(focused()).to.equal('system', 'the arrows wrap');
    press('ArrowDown');
    press('ArrowDown');
    expect(focused()).to.equal('daylight');
    expect(page.shown()).to.equal('daylight');
    el.querySelector('.theme-menu-import').focus();
    expect(page.shown()).to.equal(other, 'leaving the themes puts the chosen one back');
    expect(page.stored()).to.equal(other);
  });

  it('tries a theme of the library with its own colours', async () => {
    const el = await opened({ library: LIBRARY });
    option(el, 'solarized-light').focus();
    await waitUntil(() => page.shown() === 'solarized-light');
    expect(getComputedStyle(document.documentElement).getPropertyValue('--color-bg')).to.equal(
      '#fdf6e3',
    );
    expect(page.kept()).to.equal(null, 'nothing is kept for a theme that is only tried');
    press('Escape');
    expect(page.shown()).to.equal(own);
    await settled(40);
    expect(has(el, '.theme-menu-panel')).to.equal(false);
    expect(focusIsOn(el, '.theme-menu-button')).to.equal(true);
  });

  it('tries the theme under the mouse, and stops when the mouse leaves the list', async () => {
    const el = await opened();
    const move = (more) =>
      new PointerEvent('pointermove', { pointerType: 'mouse', bubbles: true, ...more });
    option(el, other).dispatchEvent(move({ movementX: 0, movementY: 0 }));
    expect(page.shown()).to.equal(own, 'a pointer that has not moved tries nothing');
    option(el, other).dispatchEvent(move({ movementX: 2, movementY: 1 }));
    expect(focused()).to.equal(other);
    expect(page.shown()).to.equal(other);
    option(el, own).dispatchEvent(
      new PointerEvent('pointermove', { pointerType: 'touch', bubbles: true, movementY: 9 }),
    );
    expect(page.shown()).to.equal(other, 'a finger scrolling the list tries nothing');
    el.querySelector('.theme-menu-list').dispatchEvent(
      new PointerEvent('pointerleave', { pointerType: 'mouse' }),
    );
    expect(page.shown()).to.equal(own);
    expect(focusIsOn(el, '.theme-menu-panel')).to.equal(true);
  });

  it('chooses a theme: it stays, it is stored, the menu closes', async () => {
    const el = await opened();
    option(el, other).focus();
    option(el, other).click();
    await waitUntil(() => !themeMenu.get().open);
    await settled();
    expect(page.shown()).to.equal(other);
    expect(page.stored()).to.equal(other);
    expect(has(el, '.theme-menu-panel')).to.equal(false);
    expect(focusIsOn(el, '.theme-menu-button')).to.equal(true);
  });

  it('keeps a chosen library theme in the browser, for a next load without a flash', async () => {
    const el = await opened({ library: LIBRARY });
    option(el, 'catppuccin-mocha').click();
    await waitUntil(() => !themeMenu.get().open);
    await settled();
    expect(page.stored()).to.equal('catppuccin-mocha');
    expect(page.kept().id).to.equal('catppuccin-mocha');
    expect(page.kept().variables['--color-bg']).to.equal('#1e1e2e');
    expect(page.shown()).to.equal('catppuccin-mocha');
  });

  it('follows the system again', async () => {
    const el = await opened({ theme: other });
    expect(page.shown()).to.equal(other);
    option(el, 'system').focus();
    expect(page.shown()).to.equal(own, 'what the system gives is tried');
    option(el, 'system').click();
    await waitUntil(() => !themeMenu.get().open);
    await settled();
    expect(page.stored()).to.equal('system');
    expect(page.shown()).to.equal(own);
  });

  it('offers every theme as a file, and removing only for themes of the library', async () => {
    const el = await opened({ library: LIBRARY });
    const link = el.querySelector('[data-entry="studio"] a');
    expect(link.getAttribute('href')).to.equal('/api/themes/studio/tokens');
    expect(link.download).to.equal('studio.tokens.json');
    expect(link.getAttribute('aria-label')).to.equal('Download Studio as a file');
    expect(has(el, '[data-entry="studio"] .theme-menu-remove')).to.equal(false);
    expect(has(el, '[data-entry="system"] a')).to.equal(false);
    const remove = el.querySelector('[data-entry="solarized-light"] .theme-menu-remove');
    expect(remove.getAttribute('aria-label')).to.equal('Remove Solarized Light from the library');
    // Tab stops on one theme, and on the buttons of the row one is on.
    option(el, 'solarized-light').focus();
    await settled(40);
    const stops = [...el.querySelectorAll('.theme-menu-list [tabindex="0"]')];
    expect(stops.map((stop) => stop.closest('[data-entry]').dataset.entry)).to.deep.equal(
      Array(3).fill('solarized-light'),
    );
  });

  it('removes a theme of the library after asking', async () => {
    const el = await opened({ library: LIBRARY });
    el.querySelector('[data-entry="solarized-light"] .theme-menu-remove').click();
    expect(await page.answer(false)).to.equal('Remove “Solarized Light” from the library?');
    expect(entries(el)).to.include('solarized-light');
    option(el, 'solarized-light').focus();
    press('Delete');
    await page.answer(true);
    await waitUntil(() => !entries(el).includes('solarized-light'));
    expect(page.server.library['solarized-light']).to.equal(undefined);
    expect(el.querySelector('.theme-menu-said').textContent).to.equal('Removed “Solarized Light”.');
    await settled(60);
    expect(el.contains(document.activeElement)).to.equal(true, 'the focus stays in the menu');
  });

  it('falls back and says so when the chosen theme was deleted elsewhere', async () => {
    page = startThemes({ library: LIBRARY, theme: 'solarized-light' });
    const el = await fixture(`<theme-menu></theme-menu>`);
    await waitUntil(() => page.shown() === 'solarized-light');
    delete page.server.library['solarized-light'];
    el.querySelector('.theme-menu-button').click();
    await waitUntil(() => page.stored() === 'system');
    await settled(40);
    expect(page.shown()).to.equal(own);
    expect(page.toasts()).to.deep.equal([
      'The theme “solarized-light” is no longer in the library',
    ]);
    expect(el.querySelector('.theme-menu-said').textContent).to.contain('follows the system again');
    expect(option(el, 'system').getAttribute('aria-checked')).to.equal('true');
  });

  it('still offers the built-in themes when the library cannot be read', async () => {
    const el = await opened({ down: true });
    expect(entries(el)).to.deep.equal([
      'system',
      'studio',
      'daylight',
      'midnight',
      'paper',
      'contrast',
    ]);
    expect(el.querySelector('.theme-menu-note[role="alert"]').textContent).to.contain(
      'could not be read: No library',
    );
    option(el, other).click();
    await waitUntil(() => !themeMenu.get().open);
    expect(page.shown()).to.equal(other);
  });

  it('opens from the command, closes on Escape and on a click outside, and takes a dropped file', async () => {
    page = startThemes();
    const el = await fixture(`<theme-menu></theme-menu>`);
    openThemeMenu();
    await waitUntil(() => el.querySelector('[role="radio"]'));
    await settled(40);
    expect(focused()).to.equal('system');
    el.querySelector('.theme-menu-backdrop').click();
    expect(themeMenu.get().open).to.equal(false);
    openThemeMenu();
    await waitUntil(() => el.querySelector('.theme-menu-panel'));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([SOLARIZED_LIGHT], 'solarized-light.yaml'));
    const over = new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true });
    el.querySelector('.theme-menu-backdrop').dispatchEvent(over);
    expect(over.defaultPrevented).to.equal(true, 'the page says the file can be dropped');
    el.querySelector('.theme-menu-backdrop').dispatchEvent(
      new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }),
    );
    await waitUntil(() => el.querySelector('.theme-import-name'));
    expect(el.querySelector('.theme-import-name').value).to.equal('Solarized Light');
    expect(el.querySelector('.theme-menu-panel').getAttribute('aria-label')).to.equal(
      'Import a theme',
    );
    expect(has(el, '.theme-menu-backdrop')).to.equal(false, 'the page can be used while it shows');
    closeThemeMenu();
    expect(page.shown()).to.equal(own);
  });

  it('sits in the editor bar with its shortcut, and the command opens it there', async () => {
    page = startThemes();
    const bar = await fixture(`<app-editor-bar></app-editor-bar>`);
    await settled(40);
    expect(shortcutLabels('theme.switch')).to.deep.equal(['Alt+Shift+T']);
    expect(has(bar, 'theme-toggle')).to.equal(false, 'the old toggle is gone');
    const button = bar.querySelector('theme-menu .theme-menu-button');
    expect(button.title).to.equal(`Theme: follows the system (${ownName}) (Alt+Shift+T)`);
    expect(runCommand('theme.switch')).to.equal(true);
    await waitUntil(() => has(bar, 'theme-menu [role="radio"]'));
    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(runCommand('theme.switch')).to.equal(true, 'again: it stays open');
    expect(themeMenu.get().open).to.equal(true);
    await settled(60);
    expect(bar.contains(document.activeElement)).to.equal(true, 'the focus is in the menu');
    closeThemeMenu();
    await settled(60);
    expect(document.activeElement === document.body).to.equal(
      true,
      'opened from the page, the focus goes back to the page: the next key is the editor’s',
    );
  });
});
