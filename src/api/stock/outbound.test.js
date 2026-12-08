/**
 * The way out of the stock routes: what the guard refuses, how redirects
 * are followed, how much is read. The transport is a stand-in — nothing
 * here connects anywhere (transport.test.js exercises real sockets, on
 * loopback only).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StockError } from './errors.js';
import { defaultUserAgent } from './outbound.js';
import { PUBLIC, standIn } from './testkit.js';

const refused = (pattern) => (err) => {
  assert.ok(
    err instanceof StockError,
    `a StockError, not ${err?.constructor?.name}: ${err?.message}`,
  );
  assert.equal(err.status, 403);
  assert.match(err.message, pattern);
  return true;
};

describe('stock outbound: the guard', () => {
  it('connects to the address it checked', async () => {
    const way = standIn(() => ({ body: 'hello' }));
    const got = await way.request('https://files.example/a.jpg');
    assert.equal(got.status, 200);
    assert.equal(got.body.toString(), 'hello');
    assert.deepEqual(way.calls[0].addresses, [PUBLIC]);
  });

  it('refuses private addresses in every disguise, without connecting', async () => {
    const way = standIn(() => ({ body: 'secret' }));
    const disguises = [
      ...['http://192.168.1.10/x.jpg', 'http://10.0.0.5/', 'http://127.0.0.1:6689/api/projects'],
      ...['http://localhost/x', 'http://[::1]/x', 'http://127.1/x', 'http://2130706433/x'],
      ...['http://0x7f.0.0.1/x', 'http://[::ffff:127.0.0.1]/x', 'http://169.254.169.254/latest/'],
      'https://printer.localhost/x',
    ];
    for (const address of disguises) {
      await assert.rejects(way.request(address), refused(/was refused: /), address);
    }
    assert.equal(way.calls.length, 0);
  });

  it('refuses a name that leads to a private address', async () => {
    const way = standIn(() => ({ body: 'secret' }), { addresses: { 'cdn.example': '10.1.2.3' } });
    await assert.rejects(
      way.request('https://cdn.example/picture.jpg'),
      refused(
        /cdn\.example was refused: cdn\.example is at 10\.1\.2\.3, which is a private address/,
      ),
    );
    assert.equal(way.calls.length, 0);
  });

  it('checks every redirect again', async () => {
    const way = standIn((url) =>
      url.host === 'files.example'
        ? { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } }
        : { body: 'secret' },
    );
    await assert.rejects(way.request('https://files.example/a.jpg'), refused(/169\.254\.169\.254/));
    assert.deepEqual(
      way.calls.map((call) => new URL(call.url).host),
      ['files.example'],
    );
    const named = standIn(
      (url) =>
        url.host === 'files.example'
          ? { status: 301, headers: { location: 'https://inside.example/a.jpg' } }
          : { body: 'secret' },
      { addresses: { 'inside.example': '192.168.0.7' } },
    );
    await assert.rejects(named.request('https://files.example/a.jpg'), refused(/inside\.example/));
    assert.equal(named.calls.length, 1);
  });

  it('follows a redirect to a public host, without the key that was for the first', async () => {
    const way = standIn((url) =>
      url.host === 'api.example'
        ? { status: 302, headers: { location: 'https://cdn.example/b.jpg?x=1' } }
        : { body: 'picture' },
    );
    const got = await way.request('https://api.example/a', { headers: { Authorization: 'k' } });
    assert.equal(got.url, 'https://cdn.example/b.jpg?x=1');
    assert.equal(got.body.toString(), 'picture');
    assert.equal(way.calls[0].headers.Authorization, 'k');
    assert.equal(way.calls[1].headers.Authorization, undefined);
    assert.ok(way.calls[1].headers['User-Agent']);
  });

  it('gives up on redirects without end', async () => {
    const way = standIn((url) => ({ status: 302, headers: { location: `${url.pathname}x` } }));
    await assert.rejects(way.request('https://files.example/a'), {
      ...{ status: 502, message: 'files.example redirects without end.' },
    });
    assert.equal(way.calls.length, 6);
  });

  it("asks a provider's API only on its own hosts, over HTTPS", async () => {
    const way = standIn((url) =>
      url.pathname === '/moved'
        ? { status: 302, headers: { location: 'https://elsewhere.example/v1' } }
        : { body: {} },
    );
    const hosts = ['api.example'];
    assert.equal((await way.request('https://api.example/v1', { hosts })).status, 200);
    await assert.rejects(way.request('https://other.example/v1', { hosts }), refused(/own hosts/));
    await assert.rejects(way.request('http://api.example/v1', { hosts }), refused(/over HTTPS/));
    await assert.rejects(way.request('https://api.example/moved', { hosts }), refused(/elsewhere/));
  });

  it('refuses what is not a plain web address', async () => {
    const way = standIn(() => ({ body: 'x' }));
    await assert.rejects(way.request('file:///etc/passwd'), refused(/not a web address/));
    await assert.rejects(way.request('ftp://files.example/a'), refused(/not a web address/));
    await assert.rejects(
      way.request('https://user:pw@files.example/a'),
      refused(/name or password/),
    );
    await assert.rejects(way.request('not an address'), { status: 502 });
    assert.equal(way.calls.length, 0);
  });

  it('stops reading at the size it was given', async () => {
    const big = Buffer.alloc(5000, 1);
    const honest = standIn(() => ({ body: big }));
    await assert.rejects(honest.request('https://files.example/a', { maxBytes: 4000 }), {
      status: 413,
    });
    // An answer that hides its length is cut off while it arrives.
    const hiding = standIn(() => ({ body: big, headers: { 'content-length': '' } }));
    await assert.rejects(hiding.request('https://files.example/a', { maxBytes: 4000 }), (err) => {
      assert.equal(err.status, 413);
      assert.match(err.message, /files\.example sent is larger than/);
      return true;
    });
    assert.equal(
      (await honest.request('https://files.example/a', { maxBytes: 5000 })).body.length,
      5000,
    );
  });

  it('turns a failed connection into plain words', async () => {
    const way = standIn(() => {
      throw Object.assign(new Error('connect ECONNREFUSED 93.184.216.34:443'), {
        code: 'ECONNREFUSED',
      });
    });
    await assert.rejects(way.request('https://files.example/a'), (err) => {
      assert.ok(err instanceof StockError);
      assert.equal(err.status, 502);
      assert.equal(err.message, 'files.example could not be reached.');
      assert.match(err.detail, /ECONNREFUSED/);
      return true;
    });
    const lost = standIn(() => ({ body: 'x' }), { addresses: { 'gone.example': '' } });
    await assert.rejects(lost.request('https://gone.example/a'), refused(/cannot be found/));
  });

  it('lets a proxy find a name this machine cannot — but never a private address', async () => {
    const options = { addresses: { 'far.example': '' }, proxied: true };
    const way = standIn(() => ({ body: 'x' }), options);
    assert.equal((await way.request('https://far.example/a')).status, 200);
    assert.deepEqual(way.calls[0].addresses, []);
    await assert.rejects(way.request('http://192.168.1.1/a'), refused(/private address/));
    await assert.rejects(way.request('http://localhost/a'), refused(/this machine/));
  });

  it('names itself without contact details unless told how', async () => {
    assert.match(defaultUserAgent(), /^NearEdit\/\d+\.\d+\.\d+$/);
    const plain = standIn(() => ({ body: 'x' }));
    await plain.request('https://files.example/a');
    assert.equal(plain.calls[0].headers['User-Agent'], defaultUserAgent());
    const named = standIn(() => ({ body: 'x' }), { userAgent: 'MyStudio/2 (studio@example.org)' });
    await named.request('https://files.example/a');
    assert.equal(named.calls[0].headers['User-Agent'], 'MyStudio/2 (studio@example.org)');
  });
});
