import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  finderState,
  loadProviders,
  openFinder,
  resetFinder,
  runSearch,
  setFinder,
} from './finder.js';
import { foundLine, hiddenLine, limitedLine, waitSeconds, widenLine } from './finderLines.js';
import { EMPTY_FINDER, itemKey, searchQuery } from './finderModel.js';
import { columnsOf, stepIndex } from './gridKeys.js';
import { presentKeys } from './panelEvents.js';
import { currentProvider, providerChoices, providerName, sentLine } from './providers.js';
import { PROVIDERS, fakeFetch, foundItem } from './testkit.js';

const ready = { ...EMPTY_FINDER, providers: PROVIDERS, listing: 'ready' };
let server;
afterEach(() => {
  server?.restore();
  server = null;
  resetFinder();
});

describe('the picture search as data', () => {
  it('asks the chosen provider for the words, on the timeline’s own shape', () => {
    const state = { ...ready, query: '  city   at night ' };
    assert.deepEqual(searchQuery(state, '1920x1080'), {
      ...{ provider: 'openverse', q: 'city at night', page: 1 },
      ...{ orientation: 'wide', licenses: '' },
    });
    assert.equal(searchQuery(state, '1080x1920').orientation, 'tall');
    const wide = { ...state, provider: 'nasa', shape: '', shareAlike: true, nonCommercial: true };
    assert.deepEqual(searchQuery(wide, '1080x1920', 3), {
      ...{ provider: 'nasa', q: 'city at night', page: 3, orientation: '', licenses: 'sa,nc' },
    });
    assert.equal(searchQuery({ ...state, shareAlike: true }, '').licenses, 'sa');
    assert.equal(searchQuery({ ...state, query: '   ' }, ''), null, 'nothing to ask');
    assert.equal(searchQuery({ ...state, provider: 'unsplash' }, ''), null, 'nobody to ask');
    assert.equal(searchQuery({ ...state, providers: [] }, ''), null);
  });

  it('says how much was found, and what a page left out and why', () => {
    const found = { total: 644, page: 2, pages: 33, items: [foundItem('a')] };
    assert.equal(foundLine(found), '644 found · page 2 of 33');
    assert.equal(foundLine({ total: 0, page: 1, pages: 1, items: [foundItem('a')] }), '1 picture');
    assert.equal(foundLine({ total: 12345, page: 1, pages: 0, items: [] }), '12,345 found');
    assert.equal(hiddenLine(0, null), '');
    assert.equal(
      hiddenLine(2, { orientation: '' }),
      '2 hidden on this page because their licence does not allow use in an edited video.',
    );
    assert.match(hiddenLine(5, { orientation: 'tall' }), /they are not tall, or their licence/);
    assert.equal(
      widenLine({ orientation: 'tall', licenses: '' }),
      '“Any shape” or the licence switches above may show more.',
    );
    assert.equal(
      widenLine({ orientation: '', licenses: 'sa' }),
      'The licence switches above may show more.',
    );
    assert.equal(widenLine({ orientation: '', licenses: 'sa,nc' }), '');
  });

  it('counts down a wait instead of calling it an error', () => {
    const said = 'Openverse is limiting requests. Try again in 12 s. It limits addresses.';
    assert.equal(waitSeconds(13_000, 1000), 12);
    assert.equal(waitSeconds(1000, 1000), 0);
    assert.equal(waitSeconds(0, 1000), 0);
    assert.equal(
      limitedLine(said, 13_000, 4000),
      'Openverse is limiting requests. It limits addresses. Try again in 9 s.',
    );
    assert.match(limitedLine(said, 13_000, 13_000), /You can try again now\.$/);
    assert.equal(
      limitedLine('NASA is limiting requests. Try again in a little while.', 0, 5),
      'NASA is limiting requests. Try again in a little while.',
    );
  });

  it('names providers, and says what a search sends where', () => {
    assert.equal(providerName('openverse'), 'Openverse');
    assert.equal(providerName('wikimedia'), 'Wikimedia Commons');
    assert.equal(providerName('A friend'), 'A friend');
    assert.equal(providerName(''), '');
    assert.equal(providerName('nasa', [{ ...PROVIDERS[1], name: 'NASA Images' }]), 'NASA Images');
    assert.equal(currentProvider(PROVIDERS, 'nasa').id, 'nasa');
    assert.equal(currentProvider(PROVIDERS, 'gone').id, 'openverse', 'the first that can be asked');
    assert.equal(currentProvider([], 'nasa'), undefined);
    assert.deepEqual(
      providerChoices(PROVIDERS).map((choice) => choice.label),
      ['Openverse', 'NASA', 'Unsplash — needs a key'],
    );
    assert.match(sentLine(PROVIDERS[1]), /sends your words to NASA/);
    assert.match(sentLine(undefined), /Nothing leaves this computer/);
    assert.equal(sentLine(PROVIDERS[2]), 'Nothing is sent to Unsplash: it cannot be searched yet.');
  });

  it('moves over a grid that wraps', () => {
    // 7 tiles, 3 across: rows 0-2, 3-5, 6.
    assert.equal(stepIndex(0, 'ArrowRight', 7, 3), 1);
    assert.equal(stepIndex(0, 'ArrowLeft', 7, 3), 0);
    assert.equal(stepIndex(1, 'ArrowDown', 7, 3), 4);
    assert.equal(stepIndex(4, 'ArrowDown', 7, 3), 6, 'onto the short last row');
    assert.equal(stepIndex(6, 'ArrowDown', 7, 3), 6);
    assert.equal(stepIndex(6, 'ArrowUp', 7, 3), 3);
    assert.equal(stepIndex(2, 'ArrowUp', 7, 3), 2);
    assert.equal(stepIndex(3, 'Home', 7, 3), 0);
    assert.equal(stepIndex(3, 'End', 7, 3), 6);
    assert.equal(stepIndex(3, 'x', 7, 3), 3);
    assert.equal(stepIndex(-1, 'ArrowDown', 7, 3), 0);
    assert.equal(stepIndex(0, 'ArrowDown', 0, 3), -1);
    assert.equal(columnsOf([{ top: 0 }, { top: 0 }, { top: 0.4 }, { top: 90 }]), 3);
    assert.equal(columnsOf([{ top: 0 }, { top: 0 }]), 2);
    assert.equal(columnsOf([]), 1);
  });

  it('knows which results are in the project already', () => {
    const library = [
      { source: { provider: 'nasa', id: 'PIA1' } },
      { source: { title: 'A friend’s photograph' } },
      {},
    ];
    assert.deepEqual(presentKeys(library), ['nasa:PIA1']);
    assert.equal(itemKey(foundItem('abc')), 'openverse:abc');
  });
});

describe('the picture search as state', () => {
  it('lists the providers once, and again after a failure', async () => {
    server = fakeFetch({});
    await loadProviders();
    assert.equal(finderState.get().listing, 'failed');
    assert.equal(finderState.get().listError, 'Not found');
    server.restore();
    server = fakeFetch({ 'GET /api/stock/providers': { providers: PROVIDERS } });
    await loadProviders();
    await loadProviders();
    assert.equal(finderState.get().listing, 'ready');
    assert.equal(finderState.get().providers.length, 3);
    assert.equal(server.calls.length, 1, 'asked once');
  });

  it('searches when asked, shows the answer, and chooses its first picture', async () => {
    const items = [foundItem('a'), foundItem('b', { license: 'cc0-1.0' })];
    server = fakeFetch({
      'GET /api/stock/providers': { providers: PROVIDERS },
      'GET /api/stock/search': ({ query }) => ({
        ...{ provider: query.provider, items, page: Number(query.page), pages: 33 },
        ...{ total: 644, hidden: 2 },
      }),
    });
    openFinder();
    assert.equal(finderState.get().open, true);
    assert.equal(finderState.get().focus, 1);
    // Opening asks who can be searched; the answer is on its way.
    while (finderState.get().listing !== 'ready') await new Promise((r) => setTimeout(r, 2));
    assert.equal(await runSearch(), false, 'no words: nothing is sent');
    setFinder({ query: 'forest', provider: 'nasa', nonCommercial: true });
    assert.equal(server.calls.filter((call) => call.path.endsWith('/search')).length, 0);
    assert.equal(await runSearch(2), true);
    const [call] = server.calls.filter((one) => one.path.endsWith('/search'));
    assert.deepEqual(call.query, {
      ...{ provider: 'nasa', q: 'forest', page: '2', orientation: 'wide', licenses: 'nc' },
    });
    const state = finderState.get();
    assert.deepEqual(
      [state.status, state.page, state.pages, state.total, state.hidden, state.selected],
      ['done', 2, 33, 644, 2, 'openverse:a'],
    );
    assert.equal(state.asked.q, 'forest');
  });

  it('takes “slow down” as a wait with a time, and a failure as a failure', async () => {
    let answer = [
      429,
      { error: 'Openverse is limiting requests. Try again in 12 s.', retryAfter: 12 },
    ];
    server = fakeFetch({
      'GET /api/stock/providers': { providers: PROVIDERS },
      'GET /api/stock/search': () => answer,
    });
    await loadProviders();
    setFinder({ query: 'forest' });
    const before = Date.now();
    await runSearch();
    let state = finderState.get();
    assert.equal(state.status, 'limited');
    assert.match(state.error, /limiting requests/);
    assert.ok(state.retryAt >= before + 12_000 && state.retryAt <= Date.now() + 12_000);
    answer = [502, { error: 'Openverse is not answering properly (503).', detail: 'Bad gateway' }];
    await runSearch();
    state = finderState.get();
    assert.deepEqual(
      [state.status, state.error, state.detail, state.retryAt],
      [...['failed', 'Openverse is not answering properly (503).', 'Bad gateway', 0]],
    );
    // What one provider said is not said of the next one.
    setFinder({ provider: 'nasa' });
    assert.deepEqual([finderState.get().status, finderState.get().error], ['idle', '']);
  });

  it('keeps only the answer of the latest search', async () => {
    const waits = [];
    server = fakeFetch({
      'GET /api/stock/providers': { providers: PROVIDERS },
      'GET /api/stock/search': ({ query }) =>
        new Promise((resolve) => {
          const answer = { items: [foundItem(query.q)], page: 1, pages: 1, total: 1, hidden: 0 };
          waits.push(() => resolve(answer));
        }),
    });
    await loadProviders();
    setFinder({ query: 'first' });
    const first = runSearch();
    setFinder({ query: 'second' });
    const second = runSearch();
    await new Promise((resolve) => setTimeout(resolve, 5));
    waits[1]();
    await second;
    waits[0]();
    await first;
    assert.equal(finderState.get().items[0].id, 'second');
    assert.equal(finderState.get().asked.q, 'second');
  });
});
