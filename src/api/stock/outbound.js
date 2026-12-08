/**
 * The only way out for the stock routes. Every request — a provider's API,
 * the file a provider points at, every redirect on the way — passes the
 * web clips' guard first (`../web/gate.js`): a private address is refused,
 * whatever name it hides behind, and the connection is then made to the
 * very address that was checked. A provider's API may only be on that
 * provider's own hosts, over HTTPS. Answers are read up to a size and
 * within a time, and never trusted to be what they say.
 * Contract: docs/app-spec/STOCK.md § Server.
 * @module api/stock/outbound
 */

import { readFileSync } from 'node:fs';
import { createGate } from '../web/gate.js';
import { classifyAddress, isLocalName } from '../web/ranges.js';
import { StockError } from './errors.js';
import { createTransport } from './transport.js';

/**
 * @typedef {Object} Fetched
 * @property {number} status
 * @property {import('node:http').IncomingHttpHeaders} headers
 * @property {Buffer} body
 * @property {string} url - Where the answer came from, after redirects
 * @typedef {Object} RequestOptions
 * @property {string[]} [hosts] - The only hosts allowed (a provider's API); HTTPS only then
 * @property {Record<string, string>} [headers]
 * @property {number} [maxBytes] - Longest answer read (1 MB)
 * @property {number} [timeout] - Milliseconds for the whole exchange (20 s)
 * @typedef {{ request: (address: string, options?: RequestOptions) => Promise<Fetched>,
 *   userAgent: string }} Outbound
 */

const REDIRECTS = 5;
const MOVED = [301, 302, 303, 307, 308];
/** Headers that are for one host only. */
const PRIVATE = ['authorization', 'cookie'];

/** @returns {string} How NearEdit names itself when nothing else is set: no contact details */
export function defaultUserAgent() {
  const file = new URL('../../../package.json', import.meta.url);
  return `NearEdit/${JSON.parse(readFileSync(file, 'utf8')).version}`;
}

/**
 * Read an answer whole, giving up when it grows past a size.
 * @param {import('./transport.js').Answer} answer
 * @param {number} maxBytes
 * @param {string} host
 * @returns {Promise<Buffer>}
 */
async function readBody(answer, maxBytes, host) {
  const tooBig = () =>
    new StockError(413, `What ${host} sent is larger than ${Math.round(maxBytes / 2 ** 20)} MB.`);
  if (Number(answer.headers['content-length']) > maxBytes) {
    answer.body.destroy();
    throw tooBig();
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of answer.body) {
    size += chunk.length;
    if (size > maxBytes) {
      answer.body.destroy();
      throw tooBig();
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * @param {{ userAgent?: string, proxy?: string, noProxy?: string,
 *   lookup?: (host: string, options: object) => Promise<{ address: string }[]>,
 *   transport?: import('./transport.js').Transport & { proxied?: (host: string) => boolean } }}
 *   [options] - `lookup` and `transport` are for tests
 * @returns {Outbound}
 */
export function createOutbound(options = {}) {
  const gate = createGate({ allow: '', lookup: /** @type {any} */ (options.lookup) });
  const send = options.transport || createTransport(options);
  const userAgent = options.userAgent || defaultUserAgent();

  /**
   * @param {URL} url
   * @param {string[]} [hosts]
   * @returns {Promise<string[]>} The addresses to connect to
   */
  async function admit(url, hosts) {
    const host = url.hostname.toLowerCase();
    const secure = url.protocol === 'https:';
    const refuse = (/** @type {string} */ why) =>
      new StockError(403, `${url.host || url.href} was refused: ${why}.`);
    if (!secure && url.protocol !== 'http:') throw refuse('not a web address');
    if (url.username || url.password) throw refuse('an address may not carry a name or password');
    if (hosts && (!secure || !hosts.includes(host)))
      throw refuse("a provider's API is only asked on its own hosts, over HTTPS");
    const verdict = await gate.admit(host, Number(url.port) || (secure ? 443 : 80));
    if (verdict.ok) return verdict.addresses;
    // Behind a proxy a name this machine cannot look up is the proxy's to find;
    // an address or a name that is plainly private is refused all the same.
    const named = !classifyAddress(host.replace(/^\[|\]$/g, '')).ip && !isLocalName(host);
    if (named && /cannot be found/.test(verdict.reason) && send.proxied?.(host)) return [];
    throw refuse(verdict.reason);
  }

  /** @type {Outbound['request']} */
  async function request(address, { hosts, headers = {}, maxBytes = 1e6, timeout = 20_000 } = {}) {
    if (!URL.canParse(address)) throw new StockError(502, 'A provider gave an unusable address.');
    let url = new URL(address);
    const signal = AbortSignal.timeout(timeout);
    /** @type {Record<string, string>} */
    let sent = { 'User-Agent': userAgent, Accept: '*/*', 'Accept-Encoding': 'identity' };
    sent = { ...sent, ...headers };
    try {
      for (let hop = 0; ; hop++) {
        const addresses = await admit(url, hosts);
        const answer = await send(url, { headers: sent, addresses, signal });
        const next = MOVED.includes(answer.status) && answer.headers.location;
        if (!next) {
          const body = await readBody(answer, maxBytes, url.host);
          return { status: answer.status, headers: answer.headers, body, url: url.href };
        }
        answer.body.destroy();
        if (hop >= REDIRECTS || !URL.canParse(next, url))
          throw new StockError(502, `${url.host} redirects without end.`);
        const target = new URL(next, url);
        // A key is for the host it was sent to, never for where that host points.
        if (target.host !== url.host)
          sent = Object.fromEntries(
            Object.entries(sent).filter(([name]) => !PRIVATE.includes(name.toLowerCase())),
          );
        url = target;
      }
    } catch (err) {
      if (err instanceof StockError) throw err;
      if (signal.aborted) throw new StockError(504, `${url.host} did not answer in time.`);
      throw new StockError(502, `${url.host} could not be reached.`, { detail: err.message });
    }
  }

  return { request, userAgent };
}
