/**
 * The providers that take the user's own key, against stand-ins: the
 * examples of their documentation, and a photo written to the documented
 * shape. No real key was at hand — what is checked here is that requests
 * are made as the documentation says and that each rule of the service is
 * followed (docs/app-spec/STOCK-SETUP.md has the checks with a real key).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StockError } from '../errors.js';
import { fixture, standIn } from '../testkit.js';
import { describeProviders } from './index.js';
import pexels from './pexels.js';
import unsplash from './unsplash.js';

const config = { unsplashKey: 'key-of-the-user', unsplashApp: 'my-app', pexelsKey: 'pexels-key' };
const query = (more = {}) => ({ q: 'coffee', page: 2, orientation: '', offer: {}, ...more });
const answering = (body, status = 200) => {
  const outbound = standIn(() => ({ status, body }));
  return { outbound, config };
};

describe('providers that need a key', () => {
  it('are listed as unavailable until it is set, with what to set — and never show it', () => {
    const none = describeProviders({ unsplashKey: '', unsplashApp: 'nearedit', pexelsKey: '' });
    const byId = Object.fromEntries(none.map((one) => [one.id, one]));
    assert.deepEqual(Object.keys(byId), ['openverse', 'wikimedia', 'nasa', 'unsplash', 'pexels']);
    assert.deepEqual(
      none.map((one) => one.available),
      [true, true, true, false, false],
    );
    assert.match(byId.unsplash.reason, /UNSPLASH_ACCESS_KEY/);
    assert.match(byId.pexels.reason, /PEXELS_API_KEY/);
    assert.match(byId.pexels.note, /Photos provided by Pexels/);
    assert.match(byId.openverse.note, /not endorsed or certified by Openverse/);
    const set = describeProviders(config);
    assert.ok(set.every((one) => one.available && one.reason === ''));
    assert.doesNotMatch(JSON.stringify(set), /key-of-the-user|pexels-key/);
  });
});

describe('unsplash', () => {
  it('searches with the key in the header and credits with referral links', async () => {
    const ctx = answering(fixture('unsplash-search.json'));
    const found = await unsplash.search(query({ orientation: 'wide' }), ctx);
    const [call] = ctx.outbound.calls;
    const url = new URL(call.url);
    assert.equal(url.origin + url.pathname, 'https://api.unsplash.com/search/photos');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      ...{ query: 'coffee', page: '2', per_page: '20', orientation: 'landscape' },
    });
    assert.equal(call.headers.Authorization, 'Client-ID key-of-the-user');
    assert.equal(call.headers['Accept-Version'], 'v1');
    assert.doesNotMatch(call.url, /key-of-the-user/);
    assert.deepEqual([found.total, found.pages, found.hidden], [133, 7, 0]);
    const [photo] = found.items;
    assert.equal(photo.title, 'A man drinking a coffee.');
    assert.equal(photo.creator, 'Jeff Sheldon');
    assert.equal(
      photo.creatorUrl,
      'https://unsplash.com/@ugmonk?utm_source=my-app&utm_medium=referral',
    );
    assert.equal(
      photo.pageUrl,
      'https://unsplash.com/photos/eOLpJytrbsQ?utm_source=my-app&utm_medium=referral',
    );
    assert.equal(photo.license, 'unsplash');
    // Results are shown from Unsplash's own address, as it came — its ixid included.
    assert.equal(photo.thumbUrl, fixture('unsplash-search.json').results[0].urls.small);
    assert.match(photo.thumbUrl, /^https:\/\/images\.unsplash\.com\/.+ixid=/);
  });

  it('asks for a rendition 3840 wide that keeps the ixid, and names where to report the use', async () => {
    const ctx = answering(fixture('unsplash-photo.json'));
    const picked = await unsplash.pick('eOLpJytrbsQ', ctx);
    assert.equal(new URL(ctx.outbound.calls[0].url).pathname, '/photos/eOLpJytrbsQ');
    const file = new URL(picked.files[0].url);
    assert.equal(file.host, 'images.unsplash.com');
    assert.deepEqual(
      ['w', 'fit', 'fm', 'q'].map((name) => file.searchParams.get(name)),
      ['3840', 'max', 'jpg', '85'],
    );
    assert.match(file.searchParams.get('ixid'), /^M3w0MDAw/);
    assert.equal(picked.files[0].width, 3840);
    assert.equal(picked.files[1].url, fixture('unsplash-photo.json').urls.full);
    assert.match(
      picked.used.url,
      /^https:\/\/api\.unsplash\.com\/photos\/eOLpJytrbsQ\/download\?ixid=/,
    );
    assert.equal(picked.used.headers.Authorization, 'Client-ID key-of-the-user');
    await assert.rejects(unsplash.pick('a/b', ctx), { status: 400 });
  });

  it('says that the key was not accepted, in its own words too', async () => {
    const ctx = answering(fixture('unsplash-401.json'), 401);
    await assert.rejects(unsplash.search(query(), ctx), (err) => {
      assert.ok(err instanceof StockError);
      assert.equal(err.message, 'Unsplash did not accept the key (401). Check it.');
      assert.equal(err.detail, 'OAuth error: The access token is invalid');
      assert.doesNotMatch(JSON.stringify(err), /key-of-the-user/);
      return true;
    });
  });
});

describe('pexels', () => {
  it('searches with the key as the Authorization header', async () => {
    const ctx = answering(fixture('pexels-search.json'));
    const found = await pexels.search(query({ orientation: 'tall' }), ctx);
    const [call] = ctx.outbound.calls;
    const url = new URL(call.url);
    assert.equal(url.origin + url.pathname, 'https://api.pexels.com/v1/search');
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      ...{ query: 'coffee', page: '2', per_page: '20', orientation: 'portrait' },
    });
    assert.equal(call.headers.Authorization, 'pexels-key');
    assert.deepEqual([found.page, found.total, found.pages], [1, 10000, 500]);
    assert.deepEqual(found.items[0], {
      ...{ provider: 'pexels', id: '3573351', title: 'Brown Rocks During Golden Hour' },
      ...{ creator: 'Lukas Rodriguez' },
      creatorUrl: 'https://www.pexels.com/@lukas-rodriguez-1845331',
      pageUrl: 'https://www.pexels.com/photo/trees-during-day-3573351/',
      thumbUrl:
        'https://images.pexels.com/photos/3573351/pexels-photo-3573351.png?auto=compress&cs=tinysrgb&h=350',
      ...{ width: 3066, height: 3968, license: 'pexels' },
      licenseUrl: 'https://www.pexels.com/license/',
    });
  });

  it('picks the original, with the largest ready-made rendition behind it', async () => {
    const ctx = answering(fixture('pexels-photo.json'));
    const picked = await pexels.pick('2014422', ctx);
    assert.equal(new URL(ctx.outbound.calls[0].url).pathname, '/v1/photos/2014422');
    assert.equal(picked.item.creator, 'Joey Farina');
    assert.deepEqual(
      picked.files.map((file) => file.url.replace(/^.*pexels-photo-/, '')),
      ['2014422.jpeg', '2014422.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940'],
    );
    assert.equal(picked.used, undefined);
    await assert.rejects(pexels.pick('abc', ctx), { status: 400 });
  });

  it('says when the month is used up', async () => {
    const ctx = answering('', 429);
    await assert.rejects(pexels.search(query(), ctx), (err) => {
      assert.equal(err.status, 429);
      assert.match(err.message, /^Pexels is limiting requests\. Try again in a little while\./);
      assert.match(err.message, /200 requests an hour/);
      return true;
    });
  });
});
