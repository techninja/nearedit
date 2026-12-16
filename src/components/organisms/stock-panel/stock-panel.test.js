import { fixture, expect, waitUntil } from '@open-wc/testing';
import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import ViewState from '#store/ViewState.js';
import { createEdl } from '#utils/edl/factory.js';
import { getDoc, loadDoc, undo } from '#utils/editor/session.js';
import { clearLibrary } from '#utils/media/library.js';
import { installFakeServer, loadStyles } from '#utils/media/testing/fakeServer.js';
import { finderState, resetFinder } from '#utils/stockUi/finder.js';
import { PROVIDERS, fetched, foundItem } from '#utils/stockUi/testkit.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-panel.js';

const ITEMS = ['a', 'b', 'c'].map((id) => foundItem(id));
const page = (query, more = {}) => ({
  ...{ provider: query.provider, items: ITEMS, page: Number(query.page), pages: 12 },
  ...{ total: 240, hidden: 0, ...more },
});
let server;
let answer;
const searches = () => server.calls.filter((call) => call.path === '/api/stock/search');
const stills = () => getDoc().tracks.flatMap((track) => track.clips);

async function mount(routes = {}) {
  answer = (query) => page(query);
  server = installFakeServer({
    'GET /api/stock/providers': { providers: PROVIDERS },
    'GET /api/stock/search': ({ url }) => answer(Object.fromEntries(url.searchParams)),
    'GET /api/media': { data: [], total: 0 },
    ...routes,
  });
  const stage = await fixture(
    '<div style="display:flex;width:280px;height:600px"><stock-panel></stock-panel></div>',
  );
  const el = stage.querySelector('stock-panel');
  await waitUntil(() => el.querySelector('select[name="provider"] option'), 'no providers');
  return el;
}
async function search(el, words = 'forest') {
  const box = el.querySelector('input[type="search"]');
  box.value = words;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await settle(30);
  el.querySelector('form').requestSubmit();
  await waitUntil(
    () => finderState.get().status !== 'searching' && finderState.get().status !== 'idle',
  );
  await settle(40);
}
const change = (el, name, value) => {
  const field = el.querySelector(`[name="${name}"]`);
  if (field.type === 'checkbox') field.checked = value;
  else field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('stock-panel', () => {
  before(() =>
    loadStyles([
      ...['styles/tokens.css', 'styles/editor.css', 'styles/elements.css', 'styles/fields.css'],
      ...['styles/app-blocks.css', 'styles/components-panels.css'],
    ]),
  );
  beforeEach(async () => {
    resetFinder();
    loadDoc(createEdl({ resolution: '1920x1080' }));
    await store.set(ProjectState, { projectId: 'p1', adaptationId: 'a1', loaded: true });
    await store.set(ViewState, { selection: [], cursorPosition: 2, autoCrossfade: true });
  });
  afterEach(() => {
    server?.restore();
    clearLibrary();
  });

  it('sends nothing before a search, then shows who made each picture and its licence', async () => {
    const el = await mount();
    expect(el.querySelector('.stock-panel-start')).to.exist;
    expect(el.querySelector('.stock-panel-note').textContent).to.contain(
      'Search made using Openverse',
    );
    expect(el.querySelector('.stock-panel-note a').getAttribute('href')).to.equal(
      'https://openverse.org/',
    );
    expect(searches().length).to.equal(0);
    await search(el);
    expect(searches()[0].query).to.deep.equal({
      ...{ provider: 'openverse', q: 'forest', page: '1', orientation: 'wide' },
    });
    expect(el.querySelectorAll('stock-tile').length).to.equal(3);
    expect(el.querySelector('.stock-tile-who').textContent).to.equal('by A. Person');
    expect(el.querySelector('.stock-panel-found').textContent).to.contain('Openverse');
    expect(el.querySelector('.stock-panel-found').textContent).to.contain(
      '240 found · page 1 of 12',
    );
    expect(el.querySelector('.stock-panel-note').textContent).to.contain(
      'Search made using Openverse',
    );
    expect(el.querySelector('stock-detail .stock-detail-title').textContent.trim()).to.equal(
      'Picture a',
    );
  });

  it('says so when nothing was found, and how many were hidden and why', async () => {
    const el = await mount();
    answer = (query) => page(query, { items: [], pages: 0, total: 0 });
    await search(el, 'zzzz');
    expect(el.querySelector('.stock-panel-none').textContent).to.contain(
      'Nothing found for “zzzz”',
    );
    expect(el.querySelector('stock-detail')).to.equal(null);
    answer = (query) => page(query, { items: ITEMS.slice(0, 1), hidden: 19 });
    await search(el, 'harbour');
    const hidden = el.querySelector('.stock-panel-hidden').textContent;
    expect(hidden).to.contain('19 hidden on this page because they are not wide, or their licence');
    expect(hidden).to.contain('does not allow use in an edited video');
    expect(hidden).to.contain('“Any shape” or the licence switches above may show more.');
  });

  it('says what to set for a provider that cannot be asked, in the server’s words', async () => {
    const el = await mount();
    change(el, 'provider', 'unsplash');
    await settle(40);
    const note = el.querySelector('.stock-panel-unavailable');
    expect(note.textContent).to.contain('Unsplash cannot be searched yet');
    expect(note.textContent).to.contain('Set UNSPLASH_ACCESS_KEY to an access key of your own');
    expect(el.querySelector('.stock-search-go').disabled).to.equal(true);
    expect(searches().length).to.equal(0);
  });

  it('takes a rate limit as a wait with its time, and a failure as a failure', async () => {
    const el = await mount();
    const limited = { error: 'Openverse is limiting requests. Try again in 12 s.', retryAfter: 12 };
    answer = () => [429, limited];
    await search(el);
    const wait = el.querySelector('.stock-panel-limited');
    expect(wait.getAttribute('role')).to.equal('status');
    expect(wait.classList.contains('app-callout-error')).to.equal(false);
    expect(wait.textContent).to.contain('Openverse asks to slow down');
    expect(wait.textContent).to.match(/Try again in 1[12] s\./);
    expect(wait.querySelector('button').disabled).to.equal(true);
    answer = () => [502, { error: 'Openverse is not answering properly (503). Try again later.' }];
    await search(el);
    const failed = el.querySelector('.stock-panel-failed');
    expect(failed.getAttribute('role')).to.equal('alert');
    expect(failed.textContent).to.contain('not answering properly (503)');
    answer = (query) => page(query);
    failed.querySelector('button').click();
    await waitUntil(() => el.querySelector('stock-tile'), 'trying again shows the answer');
  });

  it('turns pages, and asks again when a licence switch or the shape changes', async () => {
    const el = await mount();
    await search(el);
    el.querySelector('.stock-panel-pager [data-page="2"]').click();
    await waitUntil(() => finderState.get().page === 2);
    await settle(40);
    expect(searches().at(-1).query.page).to.equal('2');
    expect(el.querySelector('.stock-panel-pager').textContent).to.contain('Page 2 of 12');
    expect(el.querySelector('.stock-panel-pager [data-page="1"]').disabled).to.equal(false);
    change(el, 'shareAlike', true);
    await waitUntil(() => searches().at(-1).query.licenses === 'sa');
    expect(searches().at(-1).query.page).to.equal('1');
    change(el, 'nonCommercial', true);
    await waitUntil(() => searches().at(-1).query.licenses === 'sa,nc');
    change(el, 'shape', '');
    await waitUntil(() => !('orientation' in searches().at(-1).query));
    const count = searches().length;
    change(el, 'provider', 'nasa');
    await settle(60);
    expect(searches().length).to.equal(count, 'another provider is asked only on Search');
  });

  it('picks a picture: copied into the project, on the timeline, one undo step', async () => {
    const el = await mount({ 'POST /api/stock/fetch': ({ body }) => fetched(foundItem(body.id)) });
    await search(el);
    el.querySelector('stock-detail .stock-detail-add').click();
    await waitUntil(() => stills().length === 1, 'no clip was placed');
    const [clip] = stills();
    expect([clip.timelineStart, clip.timelineEnd]).to.deep.equal([2, 7]);
    expect(clip.credit.title).to.equal('Picture a');
    expect(clip.transform.kenBurns.enabled).to.equal(true);
    await waitUntil(() => el.querySelector('.stock-detail-state[data-state="done"]'));
    expect(el.querySelector('.stock-detail-state').textContent).to.contain('at 00:00:02:00');
    expect(el.querySelector('stock-tile').state).to.equal('done');
    expect(undo()).to.equal(true);
    expect(stills().length).to.equal(0);
  });

  it('says why a fetch failed, and waits when the provider limits it', async () => {
    let fetchAnswer = [422, { error: 'What the provider sent cannot be read as a picture.' }];
    const el = await mount({ 'POST /api/stock/fetch': () => fetchAnswer });
    await search(el);
    el.querySelector('stock-tile .stock-tile-add').click();
    await waitUntil(() => el.querySelector('.stock-detail-state[data-state="failed"]'));
    expect(el.querySelector('.stock-detail-state').textContent).to.contain('cannot be read');
    expect(stills().length).to.equal(0);
    fetchAnswer = [
      429,
      { error: 'Openverse is limiting requests. Try again in 8 s.', retryAfter: 8 },
    ];
    el.querySelector('stock-detail .stock-detail-add').click();
    await waitUntil(() => el.querySelector('.stock-detail-state[data-state="limited"]'));
    expect(el.querySelector('.stock-detail-state').textContent).to.match(/Try again in [78] s\./);
    expect(el.querySelector('stock-detail .stock-detail-add').disabled).to.equal(true);
  });
});
