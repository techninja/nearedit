/**
 * What `POST /stock/fetch` refuses, and what it leaves behind when it does
 * (nothing): a private address, a redirect to one, a file that is not a
 * picture, one that is too big, a work that may not be changed — and what
 * it does for Unsplash once a picture was copied. Stand-ins only.
 */
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_BYTES } from './download.js';
import { fixture, makePicture, standIn, stockServer } from './testkit.js';

const ID = '49dec960-1cc7-4738-afc6-793315cd51e9';
const FILE_HOST = 'live.staticflickr.com';
let picture;

/**
 * Fetch one Openverse picture from a server whose way out answers as told.
 * @param {(url: URL) => any} files - What the host of the file answers
 * @param {{ item?: object, addresses?: Record<string, string> }} [options]
 */
async function attempt(files, options = {}) {
  const item = { ...fixture('openverse-item.json'), ...options.item };
  const way = standIn((url) => (url.host === 'api.openverse.org' ? { body: item } : files(url)), {
    addresses: options.addresses,
  });
  const server = await stockServer(way);
  try {
    const res = await fetch(`${server.url}/stock/fetch`, {
      ...{ method: 'POST', headers: { 'content-type': 'application/json' } },
      body: JSON.stringify({ projectId: server.projectId, provider: 'openverse', id: ID }),
    });
    const stock = join(server.folder, 'stock');
    const left = existsSync(stock) ? readdirSync(stock) : [];
    return { status: res.status, body: await res.json(), left, calls: way.calls };
  } finally {
    await server.close();
  }
}

describe('stock fetch: refusals', () => {
  before(async () => {
    picture = await makePicture('64x48');
  });

  it('does not fetch from a private address', async () => {
    const literal = await attempt(() => ({ body: picture }), {
      item: { url: 'http://192.168.0.5/camera/snapshot.jpg' },
    });
    assert.equal(literal.status, 403);
    assert.match(
      literal.body.error,
      /^192\.168\.0\.5 was refused: 192\.168\.0\.5 is a private address/,
    );
    assert.deepEqual(literal.left, []);
    assert.deepEqual(
      literal.calls.map((call) => new URL(call.url).host),
      ['api.openverse.org'],
    );
    const named = await attempt(() => ({ body: picture }), {
      addresses: { [FILE_HOST]: '10.0.0.8' },
    });
    assert.equal(named.status, 403);
    assert.match(named.body.error, /live\.staticflickr\.com is at 10\.0\.0\.8/);
    assert.deepEqual(named.left, []);
  });

  it('does not follow a redirect to a private address', async () => {
    const moved = await attempt((url) =>
      url.host === FILE_HOST
        ? { status: 302, headers: { location: 'http://127.0.0.1:6689/api/media' } }
        : { body: picture },
    );
    assert.equal(moved.status, 403);
    assert.match(moved.body.error, /127\.0\.0\.1:6689 was refused/);
    assert.deepEqual(moved.left, []);
    assert.equal(moved.calls.length, 2);
  });

  it('refuses a file that is not a picture, whatever it is called', async () => {
    const page = await attempt(() => ({
      body: '<html><body>Sign in to continue</body></html>',
      headers: { 'content-type': 'image/jpeg' },
    }));
    assert.equal(page.status, 422);
    assert.match(
      page.body.error,
      /^What live\.staticflickr\.com sent is not a picture NearEdit can use/,
    );
    assert.deepEqual(page.left, []);
    // The start of a JPEG and nothing after: told as one, then found unreadable.
    const stub = Buffer.concat([Buffer.from('ffd8ffe000104a464946', 'hex'), Buffer.alloc(40)]);
    const broken = await attempt(() => ({ body: stub }));
    assert.equal(broken.status, 422);
    assert.match(broken.body.error, /cannot be read as a picture/);
    assert.deepEqual(broken.left, []);
    const missing = await attempt(() => ({ status: 404, body: 'gone' }));
    assert.equal(missing.status, 502);
    assert.match(missing.body.error, /did not give the picture \(404\)/);
  });

  it('refuses a file larger than 40 MB before reading it', async () => {
    const huge = await attempt(() => ({
      body: picture,
      headers: { 'content-length': String(MAX_BYTES + 1), 'content-type': 'image/jpeg' },
    }));
    assert.equal(huge.status, 413);
    assert.match(huge.body.error, /sent is larger than 40 MB\.$/);
    assert.deepEqual(huge.left, []);
  });

  it('does not fetch a work whose licence forbids changing it, or one it cannot read', async () => {
    const fixed = await attempt(() => ({ body: picture }), { item: { license: 'by-nd' } });
    assert.equal(fixed.status, 422);
    assert.match(
      fixed.body.error,
      /not fetched: its licence \(CC BY-ND 2\.0\) does not allow changing it/,
    );
    assert.deepEqual(
      fixed.calls.map((call) => new URL(call.url).host),
      ['api.openverse.org'],
    );
    const unread = await attempt(() => ({ body: picture }), {
      item: { license: 'sampling+', license_url: null },
    });
    assert.equal(unread.status, 422);
    assert.match(unread.body.error, /not one NearEdit can read/);
  });

  it('says which project or picture is missing', async () => {
    const way = standIn(() => ({ status: 404, body: fixture('openverse-404.json') }));
    const server = await stockServer(way);
    const post = async (body) => {
      const res = await fetch(`${server.url}/stock/fetch`, {
        ...{ method: 'POST', headers: { 'content-type': 'application/json' } },
        body: JSON.stringify(body),
      });
      return [res.status, (await res.json()).error];
    };
    try {
      const { projectId } = server;
      assert.deepEqual(await post({ projectId: 'nope', provider: 'openverse', id: ID }), [
        404,
        'Project not found',
      ]);
      assert.deepEqual(await post({ projectId, provider: 'openverse', id: ID }), [
        404,
        'Openverse has no such picture.',
      ]);
      assert.deepEqual(await post({ projectId, provider: 'openverse' }), [
        400,
        'Say which picture: id is missing.',
      ]);
      assert.deepEqual(await post({ projectId, provider: 'getty', id: '1' }), [
        404,
        'There is no provider "getty".',
      ]);
      assert.deepEqual(await post({ projectId, provider: 'pexels', id: '1' }), [
        503,
        'Pexels needs a key.',
      ]);
    } finally {
      await server.close();
    }
  });
});

describe('stock fetch: Unsplash', () => {
  /** @param {number} reportStatus - What the download endpoint answers */
  async function fetchPhoto(reportStatus) {
    const way = standIn((url) => {
      if (url.pathname.endsWith('/download')) return { status: reportStatus, body: { url: 'x' } };
      if (url.host === 'api.unsplash.com') return { body: fixture('unsplash-photo.json') };
      return { body: picture };
    });
    const server = await stockServer(way, { unsplashKey: 'my-key', unsplashApp: 'my-app' });
    try {
      const res = await fetch(`${server.url}/stock/fetch`, {
        ...{ method: 'POST', headers: { 'content-type': 'application/json' } },
        body: JSON.stringify({
          projectId: server.projectId,
          provider: 'unsplash',
          id: 'eOLpJytrbsQ',
        }),
      });
      return { status: res.status, body: await res.json(), calls: way.calls };
    } finally {
      await server.close();
    }
  }

  it('reports the download to Unsplash once the picture is in the project', async () => {
    const { status, body, calls } = await fetchPhoto(200);
    assert.equal(status, 200);
    assert.deepEqual(body.warnings, []);
    assert.deepEqual(
      calls.map((call) => new URL(call.url).host + new URL(call.url).pathname),
      [
        'api.unsplash.com/photos/eOLpJytrbsQ',
        'images.unsplash.com/photo-1416339306562-f3d12fefd36f',
        'api.unsplash.com/photos/eOLpJytrbsQ/download',
      ],
    );
    // The key goes to the API, never to the host of the picture.
    assert.equal(calls[0].headers.Authorization, 'Client-ID my-key');
    assert.equal(calls[1].headers.Authorization, undefined);
    assert.equal(calls[2].headers.Authorization, 'Client-ID my-key');
    assert.match(calls[2].url, /\?ixid=/);
    assert.doesNotMatch(JSON.stringify(body), /my-key/);
    assert.equal(body.source.license, 'unsplash');
    assert.match(body.source.creatorUrl, /utm_source=my-app&utm_medium=referral$/);
  });

  it('keeps the picture and says so when the report did not get through', async () => {
    const { status, body } = await fetchPhoto(500);
    assert.equal(status, 200);
    assert.equal(body.cached, false);
    assert.deepEqual(body.warnings, ['Unsplash could not be told of this download: 500']);
  });
});
