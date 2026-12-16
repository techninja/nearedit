/**
 * The transport on real sockets — loopback only: a request goes to the
 * address it was given and not to where the name leads, and through a
 * proxy when one is set.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { bypassesProxy, createTransport } from './transport.js';

/** @type {import('node:http').Server} */
let site;
/** @type {import('node:http').Server} */
let proxy;
const seen = { requests: [], tunnels: [] };
const portOf = (server) => server.address().port;
const listen = (server) =>
  new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
const text = async (answer) => {
  const chunks = [];
  for await (const chunk of answer.body) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
};

describe('stock transport', () => {
  before(async () => {
    site = createServer((req, res) => {
      seen.requests.push({
        url: req.url,
        host: req.headers.host,
        agent: req.headers['user-agent'],
      });
      if (req.url === '/moved') return res.writeHead(302, { location: '/there' }).end();
      res.writeHead(200, { 'content-type': 'text/plain' }).end(`you asked for ${req.url}`);
    });
    // A forward proxy that opens tunnels — to the test site, whatever name was asked for.
    proxy = createServer();
    proxy.on('connect', (req, client) => {
      seen.tunnels.push({ target: req.url, auth: req.headers['proxy-authorization'] || '' });
      if (req.url.startsWith('blocked.test')) return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      const upstream = connect(portOf(site), '127.0.0.1', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.pipe(client).pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('error', () => upstream.destroy());
    });
    await Promise.all([listen(site), listen(proxy)]);
  });

  after(() => {
    site.closeAllConnections();
    proxy.closeAllConnections();
    site.close();
    proxy.close();
  });

  it('connects to the address it is given, whatever the name would lead to', async () => {
    const send = createTransport();
    const url = new URL(`http://name-that-does-not-exist.test:${portOf(site)}/a?b=1`);
    const answer = await send(url, { addresses: ['127.0.0.1'], headers: { 'User-Agent': 'x/1' } });
    assert.equal(answer.status, 200);
    assert.equal(await text(answer), 'you asked for /a?b=1');
    const last = seen.requests.at(-1);
    assert.equal(last.host, `name-that-does-not-exist.test:${portOf(site)}`);
    assert.equal(last.agent, 'x/1');
    assert.equal(send.proxied('anything.test'), false);
  });

  it('hands a redirect back instead of following it', async () => {
    const send = createTransport();
    const url = new URL(`http://site.test:${portOf(site)}/moved`);
    const answer = await send(url, { addresses: ['127.0.0.1'] });
    answer.body.resume();
    assert.deepEqual([answer.status, answer.headers.location], [302, '/there']);
  });

  it('goes through the proxy when one is set, by name', async () => {
    const send = createTransport({ proxy: `http://user:pass@127.0.0.1:${portOf(proxy)}` });
    assert.equal(send.proxied('files.test'), true);
    const answer = await send(new URL(`http://files.test:${portOf(site)}/via`), {});
    assert.equal(await text(answer), 'you asked for /via');
    const tunnel = seen.tunnels.at(-1);
    assert.equal(tunnel.target, `files.test:${portOf(site)}`);
    assert.equal(tunnel.auth, `Basic ${btoa('user:pass')}`);
  });

  it('says so when the proxy refuses', async () => {
    const send = createTransport({ proxy: `http://127.0.0.1:${portOf(proxy)}` });
    await assert.rejects(
      send(new URL('http://blocked.test/a'), {}),
      /the proxy refused the connection \(403\)/,
    );
  });

  it('leaves the proxy out for hosts NO_PROXY names', async () => {
    const proxyUrl = `http://127.0.0.1:${portOf(proxy)}`;
    const send = createTransport({
      proxy: proxyUrl,
      noProxy: 'localhost, .internal.test,direct.test',
    });
    assert.deepEqual(
      ['direct.test', 'a.internal.test', 'internal.test', 'files.test'].map(send.proxied),
      [false, false, false, true],
    );
    assert.equal(bypassesProxy('anything.test', '*'), true);
    assert.equal(bypassesProxy('notdirect.test', 'direct.test'), false);
    assert.equal(bypassesProxy('x.direct.test', '*.direct.test'), true);
    const before = seen.tunnels.length;
    const url = new URL(`http://direct.test:${portOf(site)}/plain`);
    const answer = await send(url, { addresses: ['127.0.0.1'] });
    assert.equal(await text(answer), 'you asked for /plain');
    assert.equal(seen.tunnels.length, before);
  });
});
