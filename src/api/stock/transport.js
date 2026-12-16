/**
 * One request on a connection of our own making — never the shared agent,
 * never a second name lookup: straight to the address the guard checked,
 * or, where the server reaches the internet through a proxy (`HTTPS_PROXY`),
 * through a tunnel the proxy opens to the host by name. The answer is
 * handed over as it arrives; redirects are not followed here.
 * @module api/stock/transport
 */

import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as tlsConnect } from 'node:tls';

/**
 * @typedef {Object} Answer
 * @property {number} status
 * @property {import('node:http').IncomingHttpHeaders} headers
 * @property {import('node:http').IncomingMessage} body - Not yet read
 * @typedef {(url: URL, options: { headers?: Record<string, string>, addresses?: string[],
 *   timeout?: number, signal?: AbortSignal }) => Promise<Answer>} Transport
 */

const IDLE_MS = 20_000;

/**
 * Name resolution that answers with the addresses already checked.
 * @param {string[]} addresses
 * @returns {import('node:net').LookupFunction}
 */
function pinned(addresses) {
  const list = addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
  return (_host, options, callback) => {
    if (/** @type {any} */ (options).all) return /** @type {any} */ (callback)(null, list);
    callback(null, list[0].address, list[0].family);
  };
}

/**
 * Whether a host is reached without the proxy (`NO_PROXY`: names, `.suffix`, `*`).
 * @param {string} host
 * @param {string} noProxy
 * @returns {boolean}
 */
export function bypassesProxy(host, noProxy) {
  const name = host.toLowerCase();
  return noProxy
    .split(/[\s,]+/)
    .filter(Boolean)
    .some((entry) => {
      const rule = entry.toLowerCase().replace(/^\*(?=\.)/, '');
      if (rule === '*') return true;
      return (
        name === rule.replace(/^\./, '') || name.endsWith(rule.startsWith('.') ? rule : `.${rule}`)
      );
    });
}

/**
 * Ask a proxy for a tunnel to a host.
 * @param {URL} proxy
 * @param {string} target - `host:port`
 * @param {AbortSignal} [signal]
 * @returns {Promise<import('node:net').Socket>}
 */
function tunnel(proxy, target, signal) {
  return new Promise((resolve, reject) => {
    const auth = proxy.username
      ? {
          'Proxy-Authorization': `Basic ${btoa(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`)}`,
        }
      : {};
    const ask = httpRequest({
      ...{ host: proxy.hostname, port: Number(proxy.port) || 80, method: 'CONNECT', path: target },
      ...{ headers: { Host: target, ...auth }, agent: false, timeout: IDLE_MS, signal },
    });
    ask.once('connect', (answer, socket) => {
      if (answer.statusCode === 200) return resolve(socket);
      socket.destroy();
      reject(new Error(`the proxy refused the connection (${answer.statusCode})`));
    });
    ask.once('timeout', () => ask.destroy(new Error('the proxy did not answer')));
    ask.once('error', reject);
    ask.end();
  });
}

/**
 * @param {{ proxy?: string, noProxy?: string }} [options] - `HTTPS_PROXY` and `NO_PROXY`
 * @returns {Transport & { proxied: (host: string) => boolean }}
 */
export function createTransport({ proxy = '', noProxy = '' } = {}) {
  const via = URL.canParse(proxy) && new URL(proxy).protocol === 'http:' ? new URL(proxy) : null;
  const proxied = (/** @type {string} */ host) => !!via && !bypassesProxy(host, noProxy);

  /** @type {Transport} */
  const send = async (url, { headers = {}, addresses = [], timeout = IDLE_MS, signal } = {}) => {
    const secure = url.protocol === 'https:';
    const port = Number(url.port) || (secure ? 443 : 80);
    const host = url.hostname.replace(/^\[|\]$/g, '');
    const socket = proxied(host) ? await tunnel(via, `${url.hostname}:${port}`, signal) : null;
    // A connection of our own is only used when no agent is named; a direct one is
    // made by an agent of its own (never the shared one), with the lookup pinned.
    const connection = socket
      ? { createConnection: () => (secure ? tlsConnect({ socket, servername: host }) : socket) }
      : { agent: false, ...(addresses.length && { lookup: pinned(addresses) }) };
    const options = {
      ...{ method: 'GET', host, port, path: `${url.pathname}${url.search}` },
      ...{ headers: { Host: url.host, ...headers }, timeout, signal, ...connection },
    };
    return new Promise((resolve, reject) => {
      const request = (secure ? httpsRequest : httpRequest)(/** @type {any} */ (options));
      request.once('response', (body) =>
        resolve({ status: body.statusCode || 0, headers: body.headers, body }),
      );
      request.once('timeout', () => request.destroy(new Error(`${url.host} stopped answering`)));
      request.once('error', (err) => {
        socket?.destroy();
        reject(err);
      });
      request.end();
    });
  };
  return Object.assign(send, { proxied });
}
