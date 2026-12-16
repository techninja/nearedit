import { fixture, expect, waitUntil } from '@open-wc/testing';
import { CATPPUCCIN_MOCHA, SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { loadThemes } from '#utils/themeUi/library.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { settled, startThemes } from '#utils/themeUi/testPage.js';
import './theme-list.js';

const LIBRARY = { 'catppuccin-mocha': CATPPUCCIN_MOCHA, 'solarized-light': SOLARIZED_LIGHT };
const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
/** What the system gives, and a built-in theme of the other scheme. */
const [own, ownName, other] = systemDark
  ? ['studio', 'Studio', 'paper']
  : ['daylight', 'Daylight', 'midnight'];
const press = (key) =>
  document.activeElement.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
const option = (el, id) => el.querySelector(`[data-entry="${id}"] [role="radio"]`);
const entries = (el) => [...el.querySelectorAll('[data-entry]')].map((row) => row.dataset.entry);
const focused = () => document.activeElement.closest('[data-entry]')?.dataset.entry;
// Elements are compared as booleans: chai walks a whole element to describe a failure.
const has = (el, selector) => el.querySelector(selector) !== null;

describe('theme-list', () => {
  let page;
  /** @type {CustomEvent[]} */
  let chosen;
  /** Mount the list with the server's themes read. */
  async function listed(start) {
    page = startThemes(start);
    await loadThemes();
    chosen = [];
    const el = await fixture(`<theme-list></theme-list>`);
    el.addEventListener('theme-chosen', (event) => chosen.push(event));
    await settled(40);
    return el;
  }
  afterEach(() => page?.close());

  it('lists following the system and every theme, by its colours, the chosen one marked', async () => {
    const el = await listed({ library: LIBRARY, theme: 'midnight' });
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
    expect(el.querySelector('[data-entry="solarized-light"] theme-swatch').colors.bg).to.equal(
      '#fdf6e3',
    );
    expect(option(el, 'solarized-light').textContent).to.contain('Solarized Light');
    expect(option(el, 'solarized-light').textContent).to.contain('light');
    expect(el.querySelector('[role="radiogroup"]').getAttribute('aria-label')).to.equal('Theme');
    expect(el.textContent).to.contain('Your library');
  });

  it('has the built-in themes before the list is read, and when it cannot be', async () => {
    page = startThemes({ down: true });
    const el = await fixture(`<theme-list></theme-list>`);
    await settled(40);
    expect(entries(el)).to.deep.equal([
      'system',
      'studio',
      'daylight',
      'midnight',
      'paper',
      'contrast',
    ]);
    expect(el.querySelector('[data-entry="studio"] theme-swatch').colors.bg).to.equal('#161616');
    await loadThemes();
    await settled(40);
    expect(el.querySelector('.theme-list-note[role="alert"]').textContent).to.contain(
      'could not be read: No library',
    );
    option(el, other).click();
    await waitUntil(() => page.stored() === other);
    expect(page.shown()).to.equal(other);
  });

  it('tries a theme on the page while the keyboard is on it, and puts the real one back', async () => {
    const el = await listed({ theme: other });
    option(el, own).focus();
    expect(page.shown()).to.equal(own);
    expect(themeMenu.get().active).to.equal(own);
    press('End');
    expect(focused()).to.equal('contrast');
    expect(page.shown()).to.equal('contrast');
    press('ArrowDown');
    expect(focused()).to.equal('system', 'the arrows go around');
    press('ArrowDown');
    press('ArrowDown');
    expect(focused()).to.equal('daylight');
    expect(page.shown()).to.equal('daylight');
    press('Home');
    expect(focused()).to.equal('system');
    document.activeElement.blur();
    expect(page.shown()).to.equal(other, 'leaving the themes puts the chosen one back');
    expect(page.stored()).to.equal(other, 'trying stores nothing');
  });

  it('tries a theme of the library with its own colours, and keeps nothing', async () => {
    const el = await listed({ library: LIBRARY });
    option(el, 'solarized-light').focus();
    await waitUntil(() => page.shown() === 'solarized-light');
    const ground = getComputedStyle(document.documentElement).getPropertyValue('--color-bg');
    expect(ground).to.equal('#fdf6e3');
    expect(page.kept() === null).to.equal(true);
    document.activeElement.blur();
    expect(page.shown()).to.equal(own);
    expect(document.documentElement.style.getPropertyValue('--color-bg')).to.equal('');
  });

  it('tries the theme under the mouse, and stops when the mouse leaves the list', async () => {
    const el = await listed();
    const moved = (more) =>
      new PointerEvent('pointermove', { pointerType: 'mouse', bubbles: true, ...more });
    option(el, other).dispatchEvent(moved({ movementX: 0, movementY: 0 }));
    expect(page.shown()).to.equal(own, 'a pointer that has not moved tries nothing');
    option(el, other).dispatchEvent(moved({ movementX: 2, movementY: 1 }));
    expect(focused()).to.equal(other);
    expect(page.shown()).to.equal(other);
    option(el, own).dispatchEvent(moved({ pointerType: 'touch', movementY: 9 }));
    expect(page.shown()).to.equal(other, 'a finger scrolling the list tries nothing');
    el.querySelector('.theme-list').dispatchEvent(
      new PointerEvent('pointerleave', { pointerType: 'mouse' }),
    );
    expect(page.shown()).to.equal(own);
    expect(el.contains(document.activeElement)).to.equal(false);
  });

  it('chooses a theme: it stays, it is stored, and the list says so', async () => {
    const el = await listed();
    option(el, other).focus();
    option(el, other).click();
    await waitUntil(() => chosen.length === 1);
    await settled();
    expect(chosen[0].detail).to.deep.equal({ id: other });
    expect(chosen[0].bubbles).to.equal(true);
    expect(page.shown()).to.equal(other);
    expect(page.stored()).to.equal(other);
    expect(option(el, other).getAttribute('aria-checked')).to.equal('true');
    document.activeElement.blur();
    expect(page.shown()).to.equal(other, 'it is the real one now');
  });

  it('keeps a chosen library theme in the browser, for a next load without a flash', async () => {
    const el = await listed({ library: LIBRARY });
    option(el, 'catppuccin-mocha').click();
    await waitUntil(() => chosen.length === 1);
    await settled();
    expect(page.stored()).to.equal('catppuccin-mocha');
    expect(page.kept().id).to.equal('catppuccin-mocha');
    expect(page.kept().variables['--color-bg']).to.equal('#1e1e2e');
    expect(page.shown()).to.equal('catppuccin-mocha');
  });

  it('follows the system again', async () => {
    const el = await listed({ theme: other });
    expect(page.shown()).to.equal(other);
    option(el, 'system').focus();
    expect(page.shown()).to.equal(own, 'what the system gives is tried');
    option(el, 'system').click();
    await waitUntil(() => chosen.length === 1);
    await settled();
    expect(page.stored()).to.equal('system');
    expect(page.shown()).to.equal(own);
    expect(option(el, 'system').getAttribute('aria-checked')).to.equal('true');
  });

  it('offers every theme as a file, and removing only for themes of the library', async () => {
    const el = await listed({ library: LIBRARY });
    const link = el.querySelector('[data-entry="studio"] a');
    expect(link.getAttribute('href')).to.equal('/api/themes/studio/tokens');
    expect(link.download).to.equal('studio.tokens.json');
    expect(link.getAttribute('aria-label')).to.equal('Download Studio as a file');
    expect(has(el, '[data-entry="studio"] .theme-list-remove')).to.equal(false);
    expect(has(el, '[data-entry="system"] a')).to.equal(false);
    const remove = el.querySelector('[data-entry="solarized-light"] .theme-list-remove');
    expect(remove.getAttribute('aria-label')).to.equal('Remove Solarized Light from the library');
    // Tab stops on one theme, and on the buttons of the row one is on.
    option(el, 'solarized-light').focus();
    await settled(40);
    const stops = [...el.querySelectorAll('[tabindex="0"]')];
    expect(stops.map((stop) => stop.closest('[data-entry]').dataset.entry)).to.deep.equal(
      Array(3).fill('solarized-light'),
    );
  });

  it('removes a theme of the library after asking', async () => {
    const el = await listed({ library: LIBRARY });
    el.querySelector('[data-entry="solarized-light"] .theme-list-remove').click();
    expect(await page.answer(false)).to.equal('Remove “Solarized Light”?');
    expect(entries(el)).to.include('solarized-light');
    option(el, 'solarized-light').focus();
    press('Delete');
    await page.answer(true);
    await waitUntil(() => !entries(el).includes('solarized-light'));
    expect(page.server.library['solarized-light'] === undefined).to.equal(true);
    expect(themeMenu.get().said).to.equal('Removed “Solarized Light”.');
    option(el, 'studio').focus();
    press('Delete');
    await settled(40);
    expect(entries(el)).to.include('studio', 'a built-in theme has nothing to remove');
  });

  it('marks a theme whose file has problems, and still offers it', async () => {
    // A file put into the library by hand: the theme it builds on is not there.
    const broken = {
      $extensions: { nearedit: { name: 'Child', extends: 'not-there' } },
      interface: { $type: 'color' },
    };
    const el = await listed({ library: { child: broken } });
    expect(has(el, '[data-entry="child"] .theme-list-flaw')).to.equal(true);
    expect(option(el, 'child').textContent).to.contain('its file has problems');
    expect(option(el, 'child').title).to.contain('what it does not give is found by rule');
    expect(has(el, '[data-entry="studio"] .theme-list-flaw')).to.equal(false);
    option(el, 'child').focus();
    await waitUntil(() => page.shown() === 'child');
  });
});
