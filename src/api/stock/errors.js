/**
 * Errors of the stock routes. Every one is written for the person who
 * searched or picked: it says what went wrong — a provider that limits,
 * a key that is missing, an address that was refused, a file that is not a
 * picture — and what to do about it. Never a stack trace.
 * @module api/stock/errors
 */

/** An expected failure, with the HTTP status a route answers it with. */
export class StockError extends Error {
  /**
   * @param {number} status - 400, 403, 404, 413, 422, 429, 502, 503, 504
   * @param {string} message
   * @param {{ detail?: string, retryAfter?: number }} [extra] - `retryAfter`:
   *   seconds until asking again makes sense
   */
  constructor(status, message, extra = {}) {
    super(message);
    this.name = 'StockError';
    this.status = status;
    this.detail = extra.detail || '';
    this.retryAfter = extra.retryAfter || 0;
  }

  /** @returns {{ error: string, detail?: string, retryAfter?: number }} */
  toJSON() {
    return {
      error: this.message,
      ...(this.detail && { detail: this.detail }),
      ...(this.retryAfter && { retryAfter: this.retryAfter }),
    };
  }
}

/**
 * What a provider's refusal means, in plain words.
 * @param {string} name - The provider's name
 * @param {number} status - What it answered
 * @param {{ retryAfter?: number, said?: string, keyed?: boolean, limit?: string }} [facts] -
 *   `said`: its own words, when it gave any; `keyed`: the provider takes a
 *   key; `limit`: what is known about its limits
 * @returns {StockError}
 */
export function providerError(name, status, facts = {}) {
  const detail = (facts.said || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (status === 429) {
    const wait = facts.retryAfter > 0 ? Math.ceil(facts.retryAfter) : 0;
    const when = wait ? `Try again in ${wait} s.` : 'Try again in a little while.';
    const limit = facts.limit ? ` ${facts.limit}` : '';
    return new StockError(429, `${name} is limiting requests. ${when}${limit}`, {
      detail,
      retryAfter: wait,
    });
  }
  if ((status === 401 || status === 403) && facts.keyed)
    return new StockError(502, `${name} did not accept the key (${status}). Check it.`, { detail });
  if (status === 403) return new StockError(502, `${name} refused the request (403).`, { detail });
  if (status === 404) return new StockError(404, `${name} has no such picture.`, { detail });
  if (status >= 500)
    return new StockError(502, `${name} is not answering properly (${status}). Try again later.`, {
      detail,
    });
  return new StockError(502, `${name} answered ${status}.`, { detail });
}
