/**
 * The plain lines the picture search says about an answer: how much was
 * found, what a page left out and why, what may show more of it, and how
 * long a provider asks to wait. Pure and isomorphic.
 * @module utils/stockUi/finderLines
 */

/** @typedef {import('./finderModel.js').FinderState} FinderState */
/** @typedef {import('./finderModel.js').SearchQuery} SearchQuery */

/** @param {number} count @param {string} one @returns {string} `1 picture`, `3 pictures` */
const counted = (count, one) => `${count.toLocaleString('en')} ${one}${count === 1 ? '' : 's'}`;

/**
 * How much a search found.
 * @param {Pick<FinderState, 'total'|'page'|'pages'|'items'>} found
 * @returns {string} `644 found · page 2 of 33`
 */
export function foundLine({ total, page, pages, items }) {
  const count =
    total > 0 ? `${total.toLocaleString('en')} found` : counted(items.length, 'picture');
  return pages > 1 ? `${count} · page ${page} of ${pages.toLocaleString('en')}` : count;
}

/**
 * What a page left out, and why. Providers that cannot search by licence
 * or by shape send whole pages; what does not fit is taken out here.
 * @param {number} hidden
 * @param {SearchQuery|null} asked
 * @returns {string} '' when nothing was hidden
 */
export function hiddenLine(hidden, asked) {
  if (!(hidden > 0)) return '';
  const licence = 'their licence does not allow use in an edited video';
  const why = asked?.orientation ? `they are not ${asked.orientation}, or ${licence}` : licence;
  return `${hidden} hidden on this page because ${why}.`;
}

/**
 * What may bring hidden results in: another shape, a licence switch.
 * Said as a possibility — a provider's results can also be hidden for
 * reasons no choice changes (a picture that is marked as somebody else's).
 * @param {SearchQuery|null} asked
 * @returns {string} '' when every choice is as wide as it goes
 */
export function widenLine(asked) {
  const ways = [
    asked?.orientation && '“Any shape”',
    asked?.licenses !== 'sa,nc' && 'the licence switches above',
  ].filter(Boolean);
  if (!ways.length) return '';
  const text = `${ways.join(' or ')} may show more.`;
  return text[0].toUpperCase() + text.slice(1);
}

/**
 * Seconds until a provider that limits may be asked again.
 * @param {number} retryAt - ms; 0 when it gave no time
 * @param {number} now - ms
 * @returns {number} 0 when the wait is over, or was never known
 */
export const waitSeconds = (retryAt, now) =>
  retryAt > now ? Math.ceil((retryAt - now) / 1000) : 0;

/**
 * What to say while a provider asks to slow down — a message with a time,
 * not an error.
 * @param {string} said - The server's words: `Openverse is limiting requests. Try again in 12 s.`
 * @param {number} retryAt
 * @param {number} now
 * @returns {string}
 */
export function limitedLine(said, retryAt, now) {
  const left = waitSeconds(retryAt, now);
  // The server's sentence names the wait as it was; the countdown says what is left of it.
  const what = said.replace(/\s*Try again in \d+ s\./, '').trim();
  if (left) return `${what} Try again in ${left} s.`;
  return retryAt ? `${what} You can try again now.` : said;
}
