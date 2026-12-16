/**
 * The stock routes over HTTP, with a stand-in for the way out: who can be
 * asked, a search and its refusals, and a picked picture arriving in the
 * project with its source — found again, not fetched again. Nothing here
 * touches the network.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { insertMedia } from '#utils/edl/index.js';
import { createEdl } from '#utils/edl/factory.js';
import { probe } from '../lib/ffmpeg.js';
import { listMedia } from '../media/list.js';
import { forgetSearches } from './search.js';
import { fixture, makePicture, standIn, stockServer } from './testkit.js';

const ID = '49dec960-1cc7-4738-afc6-793315cd51e9';
let server;
let outbound;
let picture;
let wide;
/** What the stand-in answers next for a picture file. */
let file = () => ({ body: picture, headers: { 'content-type': 'image/jpeg' } });

const get = async (path) => {
  const res = await fetch(`${server.url}${path}`);
  return { status: res.status, headers: res.headers, body: await res.json() };
};
const post = async (path, body) => {
  const res = await fetch(`${server.url}${path}`, {
    ...{ method: 'POST', headers: { 'content-type': 'application/json' } },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
};

describe('stock routes', () => {
  before(async () => {
    [picture, wide] = await Promise.all([makePicture('64x48'), makePicture('4200x120')]);
    outbound = standIn((url) => {
      if (url.host === 'api.openverse.org' && url.pathname.endsWith(`${ID}/`))
        return { body: fixture('openverse-item.json') };
      if (url.host === 'api.openverse.org') return { body: fixture('openverse-search.json') };
      if (url.host === 'commons.wikimedia.org')
        return { status: 429, body: fixture('wikimedia-429.txt'), headers: { 'retry-after': '5' } };
      if (url.host === 'live.staticflickr.com') return file();
      return undefined;
    });
    server = await stockServer(outbound);
  });
  after(() => server.close());

  it('lists the providers, those without their key as unavailable', async () => {
    const { status, body } = await get('/stock/providers');
    assert.equal(status, 200);
    assert.deepEqual(
      body.providers.map((one) => [one.id, one.available, one.needsKey]),
      [
        ...[
          ['openverse', true, false],
          ['wikimedia', true, false],
          ['nasa', true, false],
        ],
        ...[
          ['unsplash', false, true],
          ['pexels', false, true],
        ],
      ],
    );
    assert.deepEqual(Object.keys(body.providers[0]), [
      ...['id', 'name', 'available', 'reason', 'needsKey', 'kinds', 'note', 'home'],
    ]);
  });

  it('searches a provider, and asks it once for the same words', async () => {
    forgetSearches();
    const first = await get('/stock/search?provider=openverse&q=%20forest%20&licenses=sa');
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body), [
      'provider',
      'items',
      'page',
      'pages',
      'total',
      'hidden',
    ]);
    assert.deepEqual([first.body.provider, first.body.items.length], ['openverse', 3]);
    const calls = outbound.calls.length;
    const again = await get('/stock/search?provider=openverse&q=Forest&licenses=sa');
    assert.deepEqual(again.body, first.body);
    assert.equal(outbound.calls.length, calls);
    const other = await get('/stock/search?provider=openverse&q=forest');
    assert.equal(other.body.items.length, 2);
    assert.equal(outbound.calls.length, calls + 1);
  });

  it('refuses a search it cannot make, saying why', async () => {
    const unknown = await get('/stock/search?provider=flickr&q=forest');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error, 'There is no provider "flickr".');
    assert.match(unknown.body.detail, /openverse, wikimedia, nasa, unsplash, pexels/);
    const keyless = await get('/stock/search?provider=unsplash&q=forest');
    assert.equal(keyless.status, 503);
    assert.equal(keyless.body.error, 'Unsplash needs a key.');
    assert.match(keyless.body.detail, /UNSPLASH_ACCESS_KEY/);
    for (const query of [
      'q=',
      'q=forest&page=0',
      'q=forest&page=x',
      'q=forest&orientation=round',
    ]) {
      const bad = await get(`/stock/search?provider=nasa&${query}`);
      assert.equal(bad.status, 400, query);
      assert.equal(typeof bad.body.error, 'string');
    }
    assert.equal((await get(`/stock/search?provider=nasa&q=${'x'.repeat(201)}`)).status, 400);
  });

  it('passes a provider that limits on as a plain message, not a stack', async () => {
    const limited = await get('/stock/search?provider=wikimedia&q=forest');
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get('retry-after'), '5');
    assert.match(
      limited.body.error,
      /^Wikimedia Commons is limiting requests\. Try again in 5 s\./,
    );
    assert.equal(limited.body.retryAfter, 5);
    assert.doesNotMatch(JSON.stringify(limited.body), /\bat \S+ \(|\.js:\d+/);
  });

  it('copies a picked picture into the project with its source, and finds it again', async () => {
    const body = { projectId: server.projectId, provider: 'openverse', id: ID };
    const made = await post('/stock/fetch', body);
    assert.equal(made.status, 200);
    const path = join(server.folder, 'stock', `openverse-${ID}.jpg`);
    assert.equal(made.body.file, path);
    assert.equal(made.body.cached, false);
    assert.deepEqual(made.body.warnings, []);
    assert.ok(readFileSync(path).equals(picture));
    const { fetchedAt, ...source } = made.body.source;
    assert.deepEqual(source, {
      ...{ provider: 'openverse', id: ID, title: 'gloomy forest', creator: 'gorchakov.artem' },
      creatorUrl: 'https://www.flickr.com/photos/56003265@N05',
      pageUrl: 'https://www.flickr.com/photos/56003265@N05/8394379683',
      ...{ license: 'cc-by-2.0', licenseUrl: 'https://creativecommons.org/licenses/by/2.0/' },
    });
    assert.ok(Math.abs(Date.parse(fetchedAt) - Date.now()) < 60_000);
    assert.deepEqual(
      JSON.parse(readFileSync(`${path}.nearedit.json`, 'utf8')).source,
      made.body.source,
    );
    // Nothing half-written stays beside it.
    assert.deepEqual(readdirSync(join(server.folder, 'stock')).sort(), [
      `openverse-${ID}.jpg`,
      `openverse-${ID}.jpg.nearedit.json`,
    ]);
    assert.deepEqual(
      [
        made.body.media.filePath,
        made.body.media.type,
        made.body.media.width,
        made.body.media.height,
      ],
      [path, 'image', 64, 48],
    );

    const calls = outbound.calls.length;
    const again = await post('/stock/fetch', body);
    assert.deepEqual([again.status, again.body.cached, again.body.file], [200, true, path]);
    assert.deepEqual(again.body.source, made.body.source);
    assert.equal(outbound.calls.length, calls);

    // The media list gives the source with the file; placing it gives the clip its credit.
    const listed = (await listMedia(server.projectId)).find((item) => item.filePath === path);
    assert.deepEqual(listed.source, made.body.source);
    const edl = insertMedia(createEdl(), listed);
    assert.deepEqual(edl.tracks[0].clips[0].credit, {
      ...{ title: 'gloomy forest', creator: 'gorchakov.artem' },
      creatorUrl: 'https://www.flickr.com/photos/56003265@N05',
      ...{ provider: 'openverse', license: 'cc-by-2.0' },
      licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
      url: 'https://www.flickr.com/photos/56003265@N05/8394379683',
    });
  });

  it('brings a picture wider than 3840 down to that width', async () => {
    file = () => ({ body: wide });
    const item = { ...fixture('openverse-item.json'), id: ID.replace(/^4/, '5') };
    const way = standIn((url) => (url.host === 'api.openverse.org' ? { body: item } : file()));
    const other = await stockServer(way);
    try {
      const res = await fetch(`${other.url}/stock/fetch`, {
        ...{ method: 'POST', headers: { 'content-type': 'application/json' } },
        body: JSON.stringify({ projectId: other.projectId, provider: 'openverse', id: item.id }),
      });
      const made = await res.json();
      assert.equal(res.status, 200);
      assert.equal((await probe(made.file)).width, 3840);
      assert.equal(made.media.width, 3840);
      assert.ok(!readdirSync(join(other.folder, 'stock')).some((name) => name.startsWith('.')));
    } finally {
      await other.close();
    }
    assert.ok(!existsSync(other.folder));
  });
});
