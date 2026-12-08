/**
 * The typed words of a text, timed by what a transcriber heard. A
 * recogniser writes what it hears — "nineteen ninety-eight" for 1998, a
 * name spelled its own way — so its words are not used: only its clock.
 * The words both sides agree on are anchors; the typed words between two
 * anchors share the time between them, by their letters. Pure.
 * Contract: docs/app-spec/SPEECH.md § In the document, "The words are known".
 * @module api/speech/align
 */

/** @typedef {import('#utils/generate/speech.js').SpokenWord} SpokenWord */

/** Below this share of typed words found again, the transcriber heard something else. */
const MIN_AGREEMENT = 0.3;

/** @param {string} word @returns {string} What two spellings of a word share */
const plain = (word) =>
  word
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The longest run of words two lists share, in order.
 * @param {string[]} a
 * @param {string[]} b
 * @returns {[number, number][]} Pairs of indexes, ascending in both
 */
export function commonWords(a, b) {
  const width = b.length + 1;
  const table = new Uint16Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i * width + j] =
        a[i] && a[i] === b[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  /** @type {[number, number][]} */
  const pairs = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] && a[i] === b[j]) pairs.push([i++, j++]);
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Time the typed words of a text by the words a transcriber heard.
 * @param {string[]} typed - The words as typed, in order
 * @param {{ word: string, start: number, end: number }[]} heard - What was
 *   heard, with seconds
 * @param {number} duration - Seconds of the sound
 * @returns {SpokenWord[]|null} Every typed word with its time; null when
 *   what was heard is not this text
 */
export function alignHeard(typed, heard, duration) {
  const said = (Array.isArray(heard) ? heard : []).filter(
    (one) =>
      Number.isFinite(one?.start) && Number.isFinite(one?.end) && typeof one.word === 'string',
  );
  const anchors = commonWords(
    typed.map(plain),
    said.map((one) => plain(one.word)),
  );
  if (!typed.length || anchors.length < Math.max(1, typed.length * MIN_AGREEMENT)) return null;
  const end = Math.max(duration || 0, said.at(-1)?.end || 0);
  /** @type {SpokenWord[]} */
  const out = [];
  // Before the first anchor, between two, and after the last: stretches without one.
  const stops = [[-1, -1], ...anchors, [typed.length, said.length]];
  for (let n = 1; n < stops.length; n++) {
    const [fromTyped, fromHeard] = stops[n - 1];
    const [toTyped, toHeard] = stops[n];
    const between = typed.slice(fromTyped + 1, toTyped);
    if (between.length) {
      // What was heard there says where the sound is; without it, the gap does.
      const inside = said.slice(fromHeard + 1, toHeard);
      const floor = fromHeard >= 0 ? said[fromHeard].end : 0;
      const roof = toHeard < said.length ? said[toHeard].start : end;
      const start = Math.max(floor, inside.length ? inside[0].start : floor);
      const stop = Math.max(start, Math.min(roof, inside.length ? inside.at(-1).end : roof));
      const letters = between.map((word) => Math.max(1, plain(word).length));
      const unit = (stop - start) / letters.reduce((sum, count) => sum + count, 0);
      let at = start;
      between.forEach((word, i) => {
        out.push({ word, start: at, end: at + letters[i] * unit });
        at += letters[i] * unit;
      });
    }
    if (toTyped < typed.length)
      out.push({ word: typed[toTyped], start: said[toHeard].start, end: said[toHeard].end });
  }
  let clock = 0;
  return out.map(({ word, start, end: stop }) => {
    const from = Math.max(clock, start);
    clock = Math.max(from, stop);
    return { word, start: Math.round(from * 1000) / 1000, end: Math.round(clock * 1000) / 1000 };
  });
}
