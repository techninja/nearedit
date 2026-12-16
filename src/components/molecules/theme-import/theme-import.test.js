import { fixture, expect, waitUntil } from '@open-wc/testing';
import { SOLARIZED_LIGHT } from '#utils/theme/testSchemes.js';
import { startImport } from '#utils/themeUi/importRun.js';
import { themeImport } from '#utils/themeUi/importState.js';
import { loadThemes } from '#utils/themeUi/library.js';
import { themeMenu } from '#utils/themeUi/menuState.js';
import { settled, startThemes } from '#utils/themeUi/testPage.js';
import './theme-import.js';

const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
const own = systemDark ? 'studio' : 'daylight';
const ground = () => getComputedStyle(document.documentElement).getPropertyValue('--color-bg');
const text = (el, selector) => el.querySelector(selector).textContent.replace(/\s+/g, ' ').trim();
const has = (el, selector) => el.querySelector(selector) !== null;

describe('theme-import', () => {
  let page;
  /** Mount the first step as the menu shows it. */
  async function mounted(start) {
    page = startThemes(start);
    await loadThemes();
    startImport();
    const el = await fixture(`<theme-import></theme-import>`);
    await settled(40);
    return el;
  }
  /** Type into the text field. */
  async function typed(el, value) {
    const field = el.querySelector('.theme-import-text');
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    await settled(40);
  }
  afterEach(() => page?.close());

  it('is where a file is given: dropped, picked, or pasted', async () => {
    const el = await mounted();
    expect(text(el, '.theme-import-title')).to.equal('Import a theme');
    expect(text(el, '.theme-import-drop')).to.contain('Drop a theme file here');
    expect(document.activeElement.textContent.trim()).to.equal('Choose a file…');
    const input = el.querySelector('.theme-import-file');
    expect(input.accept).to.contain('.yaml').and.to.contain('.json');
    expect(input.hidden).to.equal(true);
    expect(el.querySelector('.theme-import-try').disabled).to.equal(true, 'nothing to try yet');
    expect(text(el, '.theme-import-hint')).to.contain('before anything is kept');
    expect(el.querySelector('[aria-label="Back to the themes"]').title).to.contain('Escape');
  });

  it('opens the file picker from its button', async () => {
    const el = await mounted();
    let opened = 0;
    el.querySelector('.theme-import-file').addEventListener('click', (event) => {
      opened += 1;
      event.preventDefault(); // no system dialog in a test
    });
    el.querySelector('.theme-import-drop button').click();
    expect(opened).to.equal(1);
  });

  it('sends a picked file to be looked at, and says it is being read', async () => {
    const el = await mounted();
    const input = el.querySelector('.theme-import-file');
    const files = new DataTransfer();
    files.items.add(new File([SOLARIZED_LIGHT], 'solarized-light.yaml'));
    input.files = files.files;
    const said = [];
    const stop = themeImport.subscribe((state) => said.push(state.busy));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitUntil(() => themeImport.get().step === 'try');
    stop();
    expect(said).to.include('Reading…', 'it says so while the server is asked');
    expect(themeImport.get().fileName).to.equal('solarized-light.yaml');
    expect(themeImport.get().name).to.equal('Solarized Light');
    expect(ground()).to.equal('#fdf6e3', 'the page shows it');
    expect(input.value).to.equal('', 'the same file can be picked again');
  });

  it('says in plain words why a text is not a theme, and leaves the page alone', async () => {
    const el = await mounted();
    await typed(el, 'these are just words');
    expect(el.querySelector('.theme-import-try').disabled).to.equal(false);
    el.querySelector('.theme-import-try').click();
    await waitUntil(() => has(el, '[role="alert"]'));
    expect(text(el, '[role="alert"] strong')).to.equal('This could not be read as a theme.');
    expect(text(el, '[role="alert"] li')).to.equal(
      'The text is not a Base16 scheme: it has none of base00 … base0F',
    );
    expect(themeImport.get().step).to.equal('pick');
    expect(page.shown()).to.equal(own);
    expect(el.querySelector('.theme-import-text').value).to.equal('these are just words');
    expect(page.server.library).to.deep.equal({});
  });

  it('says so when a file is not JSON after all, or far too large', async () => {
    const el = await mounted();
    await typed(el, '{ "interface": ');
    el.querySelector('.theme-import-try').click();
    await waitUntil(() => has(el, '[role="alert"]'));
    expect(text(el, '[role="alert"] li')).to.match(/^The text is not JSON: /);
    const input = el.querySelector('.theme-import-file');
    const files = new DataTransfer();
    files.items.add(new File(['x'.repeat(70 * 1024)], 'film.mov'));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await waitUntil(() => text(el, '[role="alert"]').includes('too large'));
    expect(text(el, '[role="alert"]')).to.equal(
      '“film.mov” is too large to be a theme: a theme is at most 64 KB.',
    );
    expect(page.server.calls.filter((call) => call.method === 'POST').length).to.equal(1);
  });

  it('looks at pasted text straight away', async () => {
    const el = await mounted();
    const field = el.querySelector('.theme-import-text');
    field.value = SOLARIZED_LIGHT;
    field.dispatchEvent(new Event('paste', { bubbles: true }));
    await waitUntil(() => themeImport.get().step === 'try');
    expect(themeImport.get().name).to.equal('Solarized Light');
    expect(ground()).to.equal('#fdf6e3');
  });

  it('goes back to the list on its back button, with nothing on the page', async () => {
    const el = await mounted({ theme: 'midnight' });
    el.querySelector('[aria-label="Back to the themes"]').click();
    expect(themeMenu.get().view).to.equal('list');
    expect(page.shown()).to.equal('midnight');
  });
});
