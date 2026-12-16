/**
 * The providers that need no key, each against a recorded answer of the
 * real service (see ../testkit.js for what each fixture is). Nothing here
 * touches the network.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StockError } from '../errors.js';
import { fixture, standIn } from '../testkit.js';
import nasa from './nasa.js';
import openverse from './openverse.js';
import wikimedia from './wikimedia.js';

const config = { unsplashKey: '', unsplashApp: 'nearedit', pexelsKey: '' };
const query = (more = {}) => ({ q: 'forest', page: 1, orientation: '', offer: {}, ...more });
/** A context whose provider answers `body` to everything. */
const answering = (body, status = 200, headers = {}) => {
  const outbound = standIn(() => ({ status, body, headers }));
  return { outbound, config };
};
const asked = (ctx, n = 0) => new URL(ctx.outbound.calls[n].url);
const ids = (found) => found.items.map((item) => item.id.slice(0, 8));

describe('openverse', () => {
  it('asks for the licences a search offers and reads the answer', async () => {
    const ctx = answering(fixture('openverse-search.json'));
    const found = await openverse.search(query({ orientation: 'wide' }), ctx);
    const url = asked(ctx);
    assert.equal(url.origin + url.pathname, 'https://api.openverse.org/v1/images/');
    assert.equal(url.searchParams.get('license'), 'cc0,pdm,by');
    assert.equal(url.searchParams.get('aspect_ratio'), 'wide');
    assert.equal(url.searchParams.get('page_size'), '20');
    // The recording let share-alike and no-derivatives in: neither is offered by default.
    assert.deepEqual(ids(found), ['db0bb13b', '49dec960']);
    assert.deepEqual([found.page, found.pages, found.total, found.hidden], [1, 12, 240, 3]);
    assert.deepEqual(found.items[0], {
      ...{ provider: 'openverse', id: 'db0bb13b-37f8-4eb0-956a-cd250a69f742', title: 'Forest' },
      ...{ creator: 'Sean MacEntee', creatorUrl: 'https://www.flickr.com/photos/18090920@N07' },
      pageUrl: 'https://www.flickr.com/photos/18090920@N07/6342367988',
      thumbUrl: 'https://api.openverse.org/v1/images/db0bb13b-37f8-4eb0-956a-cd250a69f742/thumb/',
      ...{ width: 765, height: 1024, license: 'cc-by-2.0' },
      licenseUrl: 'https://creativecommons.org/licenses/by/2.0/',
    });
  });

  it('lets share alike in when asked, and never a work that may not be changed', async () => {
    const ctx = answering(fixture('openverse-search.json'));
    const offer = { shareAlike: true, nonCommercial: true };
    const found = await openverse.search(query({ offer }), ctx);
    assert.equal(asked(ctx).searchParams.get('license'), 'cc0,pdm,by,by-sa,by-nc,by-nc-sa');
    assert.deepEqual(ids(found), ['db0bb13b', '937a1001', '49dec960']);
    assert.equal(found.hidden, 2);
    assert.ok(found.items.every((item) => !/-nd-/.test(item.license)));
  });

  it('keeps a result without a creator and leaves out a licence it cannot read', async () => {
    const answer = fixture('openverse-search.json');
    answer.results[0].creator = null;
    answer.results[0].creator_url = null;
    answer.results[3].license = 'sampling+';
    answer.results[3].license_url = 'https://creativecommons.org/licenses/sampling+/1.0/';
    const found = await openverse.search(query(), answering(answer));
    assert.deepEqual(ids(found), ['db0bb13b']);
    assert.deepEqual([found.items[0].creator, found.items[0].creatorUrl], ['', '']);
  });

  it('gives the file of one picture, and says plainly when there is none', async () => {
    const ctx = answering(fixture('openverse-item.json'));
    const picked = await openverse.pick('49dec960-1cc7-4738-afc6-793315cd51e9', ctx);
    assert.equal(asked(ctx).pathname, '/v1/images/49dec960-1cc7-4738-afc6-793315cd51e9/');
    assert.equal(picked.item.license, 'cc-by-2.0');
    assert.deepEqual(picked.files, [
      { url: 'https://live.staticflickr.com/8043/8394379683_a49795d0e3_b.jpg', width: 1024 },
    ]);
    const gone = answering(fixture('openverse-404.json'), 404);
    await assert.rejects(
      openverse.pick('49dec960-0000-0000-0000-000000000000', gone),
      (err) =>
        err instanceof StockError && err.status === 404 && /no such picture/.test(err.message),
    );
    await assert.rejects(openverse.pick('../etc/passwd', gone), { status: 400 });
  });
});

describe('wikimedia', () => {
  it('searches files with their licence data and sorts them as ranked', async () => {
    const ctx = answering(fixture('wikimedia-search.json'));
    const found = await wikimedia.search(query({ page: 2 }), ctx);
    const url = asked(ctx);
    assert.equal(url.origin + url.pathname, 'https://commons.wikimedia.org/w/api.php');
    const params = Object.fromEntries(url.searchParams);
    assert.equal(params.gsrsearch, 'forest filetype:bitmap');
    assert.deepEqual(
      [params.generator, params.gsrnamespace, params.gsroffset, params.iiurlwidth],
      ['search', '6', '20', '330'],
    );
    // Four of the six are share alike: left out, and counted.
    assert.deepEqual(ids(found), ['59873545', '44961092']);
    assert.deepEqual([found.hidden, found.total, found.pages], [4, 10000, 500]);
    const [spruce, hall] = found.items;
    assert.equal(spruce.title, 'Spruce forest at Holma');
    assert.equal(spruce.creator, 'W.carter');
    assert.equal(spruce.creatorUrl, 'https://commons.wikimedia.org/wiki/User:W.carter');
    assert.equal(spruce.license, 'cc0-1.0');
    assert.equal(
      spruce.pageUrl,
      'https://commons.wikimedia.org/wiki/File:Spruce_forest_at_Holma.jpg',
    );
    assert.match(spruce.thumbUrl, /^https:\/\/thumb\.wikimedia\.org\/.+330px-/);
    assert.deepEqual([spruce.width, spruce.height], [4864, 3648]);
    assert.equal(hall.license, 'cc-by-4.0');
    assert.equal(hall.licenseUrl, 'https://creativecommons.org/licenses/by/4.0');
  });

  it('offers share alike when asked, with the creator read out of the markup', async () => {
    const ctx = answering(fixture('wikimedia-search.json'));
    const found = await wikimedia.search(query({ offer: { shareAlike: true } }), ctx);
    assert.equal(found.items.length, 6);
    assert.equal(found.hidden, 0);
    assert.equal(found.items[0].license, 'cc-by-sa-4.0');
    assert.doesNotMatch(found.items.map((item) => item.creator).join(' '), /[<>]|&amp;/);
    assert.ok(found.items.every((item) => item.creator.length > 2));
  });

  it('reads a file without an artist, and hides a licence it does not know', async () => {
    const answer = fixture('wikimedia-search.json');
    const pages = answer.query.pages;
    const free = pages.find((page) => page.pageid === 59873545).imageinfo[0].extmetadata;
    delete free.Artist;
    const other = pages.find((page) => page.pageid === 44961092).imageinfo[0].extmetadata;
    other.License.value = 'gfdl';
    delete other.LicenseUrl;
    const found = await wikimedia.search(query(), answering(answer));
    assert.deepEqual(ids(found), ['59873545']);
    assert.equal(found.items[0].creator, '');
    assert.equal(found.hidden, 5);
  });

  it('passes on in plain words that Wikimedia limits requests', async () => {
    const ctx = answering(fixture('wikimedia-429.txt'), 429, { 'retry-after': '7' });
    await assert.rejects(wikimedia.search(query(), ctx), (err) => {
      assert.ok(err instanceof StockError);
      assert.equal(err.status, 429);
      assert.match(err.message, /^Wikimedia Commons is limiting requests\. Try again in 7 s\./);
      assert.match(err.message, /STOCK_USER_AGENT/);
      assert.match(err.detail, /too many requests/i);
      assert.equal(err.retryAfter, 7);
      return true;
    });
  });

  it('picks the rendition 3840 wide, then the original', async () => {
    const ctx = answering(fixture('wikimedia-item.json'));
    const picked = await wikimedia.pick('59873545', ctx);
    const params = asked(ctx).searchParams;
    assert.deepEqual([params.get('pageids'), params.get('iiurlwidth')], ['59873545', '3840']);
    assert.equal(picked.item.license, 'cc0-1.0');
    assert.equal(picked.files.length, 2);
    assert.match(picked.files[0].url, /^https:\/\/thumb\.wikimedia\.org\//);
    assert.match(picked.files[1].url, /^https:\/\/upload\.wikimedia\.org\//);
    assert.equal(picked.files[1].width, 4864);
    await assert.rejects(wikimedia.pick('File:Spruce.jpg', ctx), { status: 400 });
    const missing = answering({
      batchcomplete: true,
      query: { pages: [{ pageid: 1, missing: true }] },
    });
    await assert.rejects(wikimedia.pick('1', missing), { status: 404 });
  });
});

describe('nasa', () => {
  it('searches pictures, names NASA as their source and hides what is marked as owned', async () => {
    const ctx = answering(fixture('nasa-search.json'));
    const found = await nasa.search(query({ page: 3 }), ctx);
    const url = asked(ctx);
    assert.equal(url.origin + url.pathname, 'https://images-api.nasa.gov/search');
    assert.deepEqual(
      [url.searchParams.get('media_type'), url.searchParams.get('page')],
      ['image', '3'],
    );
    // The first result of the recording credits Getty Images: not NASA's to give.
    assert.equal(found.hidden, 1);
    assert.deepEqual(
      found.items.map((item) => [item.id, item.creator]),
      [
        ['PIA18207', 'NASA/GSFC/METI/ERSDAC/JAROS, and U.S./Japan ASTER Science Team'],
        ['iss073e0420598', 'NASA/JSC'],
        ['1300145', 'NASA/EMMETT GIVEN'],
        ['ED04-0056-046', 'NASA/Jim Ross'],
        ['iss028e010043', 'NASA/Mike Fossum'],
      ],
    );
    assert.deepEqual([found.total, found.pages], [644, 33]);
    const earth = found.items[1];
    assert.equal(earth.pageUrl, 'https://images.nasa.gov/details/iss073e0420598');
    assert.match(earth.thumbUrl, /iss073e0420598~thumb\.jpg$/);
    assert.deepEqual([earth.width, earth.height, earth.license], [8256, 5504, 'nasa']);
  });

  it('picks the largest rendition up to 3840 wide', async () => {
    const ctx = answering(fixture('nasa-item.json'));
    const picked = await nasa.pick('ED04-0056-046', ctx);
    assert.equal(asked(ctx).searchParams.get('nasa_id'), 'ED04-0056-046');
    assert.equal(picked.item.title.slice(0, 22), 'A butterfly photograph');
    assert.deepEqual(
      picked.files.map((file) => [file.url.split('~')[1], file.width]),
      [
        ['orig.jpg', 3000],
        ['large.jpg', 1920],
        ['medium.jpg', 1280],
        ['small.jpg', 640],
        ['thumb.jpg', 640],
      ],
    );
    await assert.rejects(nasa.pick('no-such-id', answering({ collection: { items: [] } })), {
      status: 404,
    });
  });

  it('takes a JPEG rendition when the original is a TIFF or far too wide', async () => {
    const search = fixture('nasa-search.json').collection.items;
    const only = (id) => ({
      collection: { items: search.filter((one) => one.data[0].nasa_id === id) },
    });
    const tiff = await nasa.pick('1300145', answering(only('1300145')));
    assert.deepEqual([tiff.files[0].url.split('~')[1], tiff.files[0].width], ['large.jpg', 1920]);
    assert.ok(tiff.files.every((file) => !/\.tif/.test(file.url)));
    const huge = await nasa.pick('iss073e0420598', answering(only('iss073e0420598')));
    assert.deepEqual(
      huge.files.map((file) => file.width),
      [1920, 1280, 640, 640, 8256],
    );
  });
});
