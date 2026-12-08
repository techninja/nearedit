import { fixture, expect, waitUntil } from '@open-wc/testing';
import { createEdl } from '#utils/edl/factory.js';
import { loadDoc } from '#utils/editor/session.js';
import { clearLibrary, loadLibrary } from '#utils/media/library.js';
import { installFakeServer, loadStyles, mediaItem } from '#utils/media/testing/fakeServer.js';
import { findPictures } from '#utils/stockUi/commands.js';
import { resetFinder } from '#utils/stockUi/finder.js';
import { PROVIDERS } from '#utils/stockUi/testkit.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './media-bin.js';

const SOURCE = {
  ...{ provider: 'openverse', id: '4f62', title: 'Perth City at Night', creator: 'Lin Okafor' },
  ...{ pageUrl: 'https://example.org/p/4f62', license: 'cc-by-2.0' },
};
const LIBRARY = [
  mediaItem('talk.mp4'),
  mediaItem('openverse-4f62.jpg', { relativePath: 'stock/openverse-4f62.jpg', source: SOURCE }),
];
let server;

async function mount() {
  server = installFakeServer({
    'GET /api/media': { data: LIBRARY, total: LIBRARY.length },
    'GET /api/intelligence/status': {},
    'GET /api/sidecar': { exists: false },
    'GET /api/stock/providers': { providers: PROVIDERS },
  });
  loadDoc(createEdl());
  const stage = await fixture(
    '<div style="display:flex;width:320px;height:700px"><media-bin></media-bin></div>',
  );
  const el = stage.querySelector('media-bin');
  await loadLibrary('p1');
  await waitUntil(() => el.querySelectorAll('media-row').length === 2, 'no rows');
  return el;
}
const row = (el, name) =>
  [...el.querySelectorAll('media-row')].find((one) => one.item.filename === name);
const modes = (el) => [...el.querySelectorAll('.media-bin-modes button')];

describe('media-bin and found pictures', () => {
  before(() =>
    loadStyles([
      ...['styles/tokens.css', 'styles/editor.css', 'styles/elements.css', 'styles/fields.css'],
      'styles/components-panels.css',
    ]),
  );
  afterEach(() => {
    server?.restore();
    clearLibrary();
    resetFinder();
  });

  it('marks a file that carries a source, and finds it by its title and creator', async () => {
    const el = await mount();
    const mark = row(el, 'openverse-4f62.jpg').querySelector('.media-row-source');
    expect(mark.textContent).to.equal('Openverse');
    expect(mark.title).to.contain('“Perth City at Night” by Lin Okafor — CC BY 2.0');
    expect(mark.title).to.contain('carry the credit');
    expect(row(el, 'talk.mp4').querySelector('.media-row-source')).to.equal(null);
    const box = el.querySelector('media-toolbar input[type="search"]');
    box.value = 'okafor';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => el.querySelectorAll('media-row').length === 1);
    expect(el.querySelector('media-row').item.filename).to.equal('openverse-4f62.jpg');
  });

  it('says in the quick look where the file is from and under which licence', async () => {
    const el = await mount();
    row(el, 'openverse-4f62.jpg').querySelector('.media-row').click();
    await waitUntil(() => el.querySelector('.media-details-source'), 'no source block');
    const block = el.querySelector('.media-details-source');
    expect(block.textContent).to.contain(
      '“Perth City at Night” by Lin Okafor · found on Openverse',
    );
    expect(block.querySelector('.stock-mark').textContent).to.equal('CC BY');
    expect(block.querySelector('a').getAttribute('href')).to.equal('https://example.org/p/4f62');
  });

  it('switches between the project’s files and finding pictures', async () => {
    const el = await mount();
    expect(modes(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
      ...['true', 'false'],
    ]);
    modes(el)[1].click();
    await waitUntil(() => el.querySelector('stock-panel'), 'no search');
    expect(el.querySelector('media-row')).to.equal(null);
    expect(modes(el)[1].getAttribute('aria-pressed')).to.equal('true');
    await waitUntil(() => el.querySelector('stock-search select[name="provider"] option'));
    modes(el)[0].click();
    await waitUntil(() => el.querySelectorAll('media-row').length === 2);
    expect(el.querySelector('stock-panel')).to.equal(null);
  });

  it('opens on the search, keyboard in its box, for the command “Find pictures…”', async () => {
    const el = await mount();
    findPictures();
    await waitUntil(() => el.querySelector('stock-search input[type="search"]'));
    await settle(120);
    expect(document.activeElement).to.equal(el.querySelector('stock-search input[type="search"]'));
  });
});
