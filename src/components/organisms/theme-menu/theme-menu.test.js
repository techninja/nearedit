import { fixture, expect, waitUntil } from '@open-wc/testing';
import { runCommand } from '#utils/commands/registry.js';
import { shortcutLabels } from '#utils/keyboard/index.js';
import { CATPPUCCIN_MOCHA, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { closeThemeMenu, openThemeMenu } from '#utils/themeUi/menu.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { settled, startThemes } from '#utils/themeUi/testPage.js';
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
    expect(button.getAttribute('aria-haspopup')).to.equal('dialog');
    expect(has(el, '.theme-menu-panel')).to.equal(false);
  });

  it('opens on the list of themes, the focus on the chosen one, the page as it was', async () => {
    const el = await opened({ library: LIBRARY, theme: 'midnight' });
    expect(el.querySelector('.theme-menu-panel').getAttribute('role')).to.equal('dialog');
    expect(el.querySelector('.theme-menu-panel').getAttribute('aria-label')).to.equal('Theme');
    expect(el.querySelectorAll('theme-list [role="radio"]').length).to.equal(8);
    expect(focused()).to.equal('midnight');
    expect(page.shown()).to.equal('midnight', 'opening changes nothing on the page');
    expect(el.querySelector('.theme-menu-button').getAttribute('aria-label')).to.equal(
      'Theme: Midnight',
    );
    expect(el.querySelector('.theme-menu-button').getAttribute('aria-expanded')).to.equal('true');
    expect(has(el, '.theme-menu-import')).to.equal(true);
  });

  it('waits for the library before the focus goes to a chosen library theme', async () => {
    const el = await opened({ library: LIBRARY, theme: 'solarized-light' });
    await settled(60);
    expect(focused()).to.equal('solarized-light');
    expect(page.shown()).to.equal('solarized-light', 'no other theme was tried on the way');
  });

  it('closes on Escape: what was tried leaves the page, the focus goes back', async () => {
    const el = await opened();
    option(el, other).focus();
    expect(page.shown()).to.equal(other);
    press('Escape');
    expect(page.shown()).to.equal(own);
    await settled(40);
    expect(has(el, '.theme-menu-panel')).to.equal(false);
    expect(focusIsOn(el, '.theme-menu-button')).to.equal(true);
    expect(page.stored() === undefined).to.equal(true);
  });

  it('closes when a theme is chosen, and names it on the button', async () => {
    const el = await opened();
    option(el, other).click();
    await waitUntil(() => !themeMenu.get().open);
    await settled(40);
    expect(page.shown()).to.equal(other);
    expect(page.stored()).to.equal(other);
    expect(has(el, '.theme-menu-panel')).to.equal(false);
    expect(focusIsOn(el, '.theme-menu-button')).to.equal(true);
    expect(el.querySelector('.theme-menu-button').getAttribute('aria-label')).to.contain('Theme: ');
    expect(el.querySelector('.theme-menu-button').getAttribute('aria-label')).to.not.contain(
      'follows',
    );
  });

  it('keeps Tab inside, stopping on one theme and the buttons of its row', async () => {
    const el = await opened({ library: LIBRARY });
    option(el, 'solarized-light').focus();
    await settled(40);
    el.querySelector('.theme-menu-import').focus();
    await settled(40);
    const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.activeElement.dispatchEvent(forward);
    expect(forward.defaultPrevented).to.equal(true, 'from the last control Tab goes around');
    expect(focused()).to.equal('system', 'to the chosen theme, not to the first button there is');
    press('Tab', { shiftKey: true });
    expect(focusIsOn(el, '.theme-menu-import')).to.equal(true);
    press('ArrowDown');
    expect(focused()).to.equal('system', 'an arrow outside the themes goes to the chosen one');
  });

  it('keeps what is typed in it from the editor’s shortcuts', async () => {
    const el = await opened();
    let reached = 0;
    const count = () => (reached += 1);
    window.addEventListener('keydown', count);
    press('s');
    press('Delete');
    window.removeEventListener('keydown', count);
    expect(reached).to.equal(0);
    expect(has(el, '.theme-menu-panel')).to.equal(true);
  });

  it('says so when the chosen theme was deleted elsewhere, and follows the system', async () => {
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

  it('finds out on a page load that the chosen theme is gone', async () => {
    page = startThemes({ theme: 'removed-by-hand' });
    await fixture(`<theme-menu></theme-menu>`);
    await waitUntil(() => page.stored() === 'system');
    expect(page.toasts()).to.deep.equal([
      'The theme “removed-by-hand” is no longer in the library',
    ]);
    expect(page.shown()).to.equal(own);
  });

  it('goes to bringing a theme in, and back with Escape', async () => {
    const el = await opened();
    el.querySelector('.theme-menu-import').click();
    await waitUntil(() => has(el, 'theme-import .theme-import-drop'));
    expect(el.querySelector('.theme-menu-panel').getAttribute('aria-label')).to.equal(
      'Import a theme',
    );
    expect(has(el, 'theme-list')).to.equal(false);
    await settled(40);
    press('Escape');
    await waitUntil(() => has(el, 'theme-list'));
    await settled(40);
    expect(themeMenu.get().open).to.equal(true, 'one level back, not out');
    expect(focusIsOn(el, '.theme-menu-import')).to.equal(true);
    // The back button does the same.
    el.querySelector('.theme-menu-import').click();
    await waitUntil(() => has(el, '[aria-label="Back to the themes"]'));
    el.querySelector('[aria-label="Back to the themes"]').click();
    await waitUntil(() => has(el, 'theme-list'));
    await settled(60);
    expect(focusIsOn(el, '.theme-menu-import')).to.equal(true);
  });

  it('closes on a click outside, and looks at a file dropped on the page behind it', async () => {
    page = startThemes();
    const el = await fixture(`<theme-menu></theme-menu>`);
    openThemeMenu();
    await waitUntil(() => has(el, '[role="radio"]'));
    el.querySelector('.theme-menu-backdrop').click();
    expect(themeMenu.get().open).to.equal(false);
    openThemeMenu();
    await waitUntil(() => has(el, '.theme-menu-backdrop'));
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([SOLARIZED_LIGHT], 'solarized-light.yaml'));
    const over = new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true });
    el.querySelector('.theme-menu-backdrop').dispatchEvent(over);
    expect(over.defaultPrevented).to.equal(true, 'the page says the file can be dropped');
    el.querySelector('.theme-menu-backdrop').dispatchEvent(
      new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }),
    );
    await waitUntil(() => has(el, 'theme-trial .theme-trial-name'));
    expect(el.querySelector('.theme-trial-name').value).to.equal('Solarized Light');
    expect(page.shown()).to.not.equal(own);
    expect(has(el, '.theme-menu-backdrop')).to.equal(false, 'the page can be used while it shows');
    // While one file is on trial, another dropped anywhere on the page takes its place.
    const next = new DataTransfer();
    next.items.add(new File([CATPPUCCIN_MOCHA], 'catppuccin.yaml'));
    const dropped = new DragEvent('drop', { dataTransfer: next, bubbles: true, cancelable: true });
    document.body.dispatchEvent(dropped);
    expect(dropped.defaultPrevented).to.equal(true, 'the browser does not open the file');
    await waitUntil(() => el.querySelector('.theme-trial-name')?.value === 'Catppuccin Mocha');
    closeThemeMenu();
    expect(page.shown()).to.equal(own);
  });

  it('leaves alone what is dragged for another purpose, and every drop while it is closed', async () => {
    page = startThemes();
    const el = await fixture(`<theme-menu></theme-menu>`);
    const file = new DataTransfer();
    file.items.add(new File([SOLARIZED_LIGHT], 'solarized-light.yaml'));
    const closed = new DragEvent('drop', { dataTransfer: file, bubbles: true, cancelable: true });
    document.body.dispatchEvent(closed);
    expect(closed.defaultPrevented).to.equal(false, 'closed: not the menu’s business');
    openThemeMenu();
    await waitUntil(() => has(el, '[role="radio"]'));
    const clip = new DataTransfer();
    clip.setData('application/x-nearedit-media', '{}');
    clip.setData('text/plain', 'https://example.com/picture');
    const own = new DragEvent('drop', { dataTransfer: clip, bubbles: true, cancelable: true });
    document.body.dispatchEvent(own);
    expect(own.defaultPrevented).to.equal(false, 'something of the editor’s own is no theme');
    const taken = new DragEvent('drop', { dataTransfer: file, bubbles: true, cancelable: true });
    document.body.addEventListener('drop', (event) => event.preventDefault(), { once: true });
    document.body.dispatchEvent(taken);
    await settled(40);
    expect(themeMenu.get().view).to.equal('list', 'a drop another part of the page took');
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
