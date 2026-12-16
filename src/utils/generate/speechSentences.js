/**
 * Where the sentences of a narration end — for the pauses a stand-in
 * leaves room for, and for the `segments` a transcript carries beside its
 * words. Isomorphic and pure. Contract: docs/app-spec/SPEECH.md.
 * @module utils/generate/speechSentences
 */

/** @typedef {import('./speech.js').SpokenWord} SpokenWord */
/** @typedef {{ id: number, start: number, end: number, text: string }} SpokenSentence */

/** Words that end with a full stop and no sentence: titles before a name. */
const TITLES = /^(dr|mr|mrs|ms|prof|st|mt|sr|jr|vs|no|gen|col|lt|sgt|rev)\.$/i;

/**
 * @param {string} word
 * @param {string} [next] - The word after it
 * @returns {boolean} True for a word that ends a sentence: "cut." and
 *   "really?" do; "Dr." and "J." do not, and "U.S." or "a.m." only before a
 *   word that begins with a capital
 */
export function endsSentence(word, next) {
  if (!/[.!?…]["'”’)\]]*$/.test(word)) return false;
  const bare = word.replace(/^["'“‘([]+|["'”’)\]]+$/g, '');
  if (!bare.endsWith('.')) return true;
  if (TITLES.test(bare) || /^\p{L}\.$/u.test(bare)) return false;
  const dotted = /\p{L}\.\p{L}/u.test(bare);
  return !dotted || next === undefined || /^["'“‘([]*\p{Lu}/u.test(next);
}

/**
 * The sentences of timed words — the `segments` a transcript carries
 * beside its words.
 * @param {SpokenWord[]} words
 * @returns {SpokenSentence[]}
 */
export function sentencesOf(words) {
  /** @type {SpokenSentence[]} */
  const sentences = [];
  /** @type {SpokenWord[]} */
  let open = [];
  const close = () => {
    if (!open.length) return;
    const text = open.map((one) => one.word).join(' ');
    sentences.push({ id: sentences.length, start: open[0].start, end: open.at(-1).end, text });
    open = [];
  };
  words.forEach((word, i) => {
    open.push(word);
    if (endsSentence(word.word, words[i + 1]?.word)) close();
  });
  close();
  return sentences;
}
