/**
 * Allow-list gate for remote media fetches. Checks a URL's hostname against
 * REMOTE_MEDIA_ALLOW (or an explicit list passed by the installer) and
 * refuses private addresses via the web/ranges helper.
 * Contract: docs/app-spec/STARTERS.md § Allowed origins.
 * @module api/remote/gate
 */

import { isAllowed, parseAllowList } from '../web/allow.js';
import { classifyAddress, isLocalName } from '../web/ranges.js';

/**
 * @param {string} url
 * @param {string|string[]} allow - Comma-separated hostnames or an array
 * @returns {{ ok: boolean, reason: string }}
 */
export function checkRemoteUrl(url, allow) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'not a valid URL' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'only http and https are allowed' };
  }
  const host = parsed.hostname;
  const port = Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);

  // Refuse private / loopback addresses regardless of the allow list.
  const { kind } = classifyAddress(host);
  if (kind || isLocalName(host)) {
    return { ok: false, reason: `${host} is a private address` };
  }

  const patterns = parseAllowList(allow);
  if (!isAllowed(patterns, host, port)) {
    return { ok: false, reason: `${host} is not in REMOTE_MEDIA_ALLOW` };
  }
  return { ok: true, reason: '' };
}
