/**
 * Narration as text — the parts of generated speech that need no engine: a
 * script in paragraphs, how long a text takes to say at a reading speed,
 * the words of a text spread over a length of sound, and the sentences of
 * a list of timed words. Isomorphic and pure.
 * Contract: docs/app-spec/SPEECH.md § In the document.
 * @module utils/generate/speech
 */

/**
 * A word of narration with the seconds it is heard at — the shape the
 * transcribers write into a sidecar.
 * @typedef {{ word: string, start: number, end: number }} SpokenWord
 */
/** @typedef {{ id: number, start: number, end: number, text: string }} SpokenSentence */

/**
 * Letters a voice says in a second at speed 1, pauses apart: what the
 * built-in engine measures at over its English voices (SPEECH.md § Measured).
 */
export const READING_RATE = 15.2;
/** What a pause is worth in letters: after a comma, and after a full stop. */
const CLAUSE_PAUSE = 3;
const SENTENCE_PAUSE = 7;
/** Silence before the first word and after the last, seconds. */
const LEAD = 0.1;
const TAIL = 0.25;

/** @param {number} seconds @returns {number} To the millisecond */
const ms = (seconds) => Math.round(seconds * 1000) / 1000;

/**
 * The words of a text as they were typed: what stands between blanks,
 * marks and all.
 * @param {unknown} text
 * @returns {string[]}
 */
export function typedWords(text) {
  return typeof text === 'string' ? text.split(/\s+/).filter(Boolean) : [];
}

/**
 * A script in paragraphs: one for each clip. Paragraphs are parted by an
 * empty line; a script without an empty line has one paragraph a line.
 * Inside a paragraph a line break is a blank.
 * @param {unknown} script
 * @returns {string[]} The paragraphs that say something, in order
 */
export function splitParagraphs(script) {
  if (typeof script !== 'string') return [];
  const text = script.replace(/\r\n?/g, '\n');
  const parts = /\n[ \t]*\n/.test(text) ? text.split(/\n[ \t]*\n+/) : text.split('\n');
  return parts
    .map((part) => typedWords(part).join(' '))
    .filter((part) => /[\p{L}\p{N}]/u.test(part));
}

/** @param {string} word @returns {boolean} True for a word that ends a sentence */
const endsSentence = (word) => /[.!?…]["'”’)\]]*$/.test(word);

/**
 * How much room each word takes: its letters, and the pause its mark asks
 * for — none after the last.
 * @param {string[]} words
 * @returns {{ sound: number, pause: number }[]} In letters
 */
function weigh(words) {
  return words.map((word, i) => {
    const letters = (word.match(/[\p{L}\p{N}]/gu) || []).length;
    const clause = /[,;:—–]["'”’)\]]*$/.test(word);
    const pause = endsSentence(word) ? SENTENCE_PAUSE : clause ? CLAUSE_PAUSE : 0;
    return { sound: Math.max(1, letters), pause: i === words.length - 1 ? 0 : pause };
  });
}

/** @param {{ sound: number, pause: number }[]} weights @returns {number} Their sum, in letters */
const sum = (weights) => weights.reduce((total, { sound, pause }) => total + sound + pause, 0);

/**
 * How long a text takes to say — the length of a stand-in, until an engine
 * has said it.
 * @param {unknown} text
 * @param {number} [speed=1]
 * @returns {number} Seconds, at least half a second
 */
export function estimateSpeech(text, speed = 1) {
  const pace = READING_RATE * (speed > 0 ? speed : 1);
  const letters = sum(weigh(typedWords(text)));
  return ms(Math.max(0.5, letters ? LEAD + letters / pace + TAIL : 0));
}

/**
 * The words of a text spread over a length of sound by their letters, with
 * room for the pauses its marks ask for — for an engine that says nothing
 * about time, when no transcriber is there to listen.
 * @param {unknown} text
 * @param {number} duration - Seconds of sound
 * @returns {SpokenWord[]} Every typed word, in order, inside the sound
 */
export function spreadWords(text, duration) {
  const words = typedWords(text);
  const weights = weigh(words);
  const total = sum(weights);
  const length = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const lead = Math.min(LEAD, length * 0.05);
  const unit = total ? Math.max(0, length - lead - Math.min(TAIL, length * 0.1)) / total : 0;
  let at = lead;
  return words.map((word, i) => {
    const start = at;
    at += weights[i].sound * unit;
    const spoken = { word, start: ms(start), end: ms(at) };
    at += weights[i].pause * unit;
    return spoken;
  });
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
  for (const word of words) {
    open.push(word);
    if (endsSentence(word.word)) close();
  }
  close();
  return sentences;
}
