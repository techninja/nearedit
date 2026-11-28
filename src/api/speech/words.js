/**
 * When every word of a narration is heard — the transcript a take carries
 * in its sidecar, in the shape the transcribers write, with the words as
 * they were typed. The engine's own timing is used when it has one; an
 * engine without has its sound listened to by the configured transcriber,
 * whose clock times the typed words (`align.js`); and where no transcriber
 * is there, the words are spread over the sound by their length.
 * Contract: docs/app-spec/SPEECH.md § In the document, "The words are known".
 * @module api/speech/words
 */

import { sentencesOf, spreadWords, typedWords } from '#utils/generate/speech.js';
import { getSettings } from '../intelligence/settings.js';
import { defaultDeps } from '../intelligence/steps/types.js';
import { resolveTranscriber } from '../intelligence/transcription/index.js';
import { languageCode } from '../intelligence/transcription/languages.js';
import { probe } from '../lib/ffmpeg.js';
import { alignHeard } from './align.js';

/** @typedef {import('#utils/generate/speech.js').SpokenWord} SpokenWord */
/**
 * @typedef {Object} Timed
 * @property {SpokenWord[]} words - Every typed word, in order
 * @property {string} provider - Where the times are from: the engine's id,
 *   `<transcriber>+text`, `spread`, or `estimate` for a stand-in
 * @property {string} note - What a person should know: '' usually
 */
/** @typedef {(file: string, options: { language: string, signal?: AbortSignal }) =>
 *   Promise<{ name: string, words: any[] } | null>} Listen */

/**
 * The times an engine gave, on the words as typed — when they are whole.
 * @param {string[]} typed
 * @param {unknown} given - `[{ word, start, end }]`, one for each typed word
 * @returns {SpokenWord[]|null} null when there are none, or not one a word
 */
export function ownWords(typed, given) {
  if (!Array.isArray(given) || !typed.length || given.length !== typed.length) return null;
  let clock = 0;
  /** @type {SpokenWord[]} */
  const words = [];
  for (const [i, one] of given.entries()) {
    if (!Number.isFinite(one?.start) || !Number.isFinite(one?.end)) return null;
    const start = Math.max(clock, one.start);
    clock = start;
    words.push({ word: typed[i], start, end: Math.max(start, one.end) });
  }
  return words;
}

/**
 * Let the configured transcriber listen to a file.
 * @type {Listen}
 */
export async function listen(file, { language, signal }) {
  const settings = getSettings();
  const resolved = await resolveTranscriber(settings, defaultDeps);
  if (!resolved.provider) return null;
  try {
    const wanted = languageCode(language || settings.transcription.language);
    const heard = await resolved.provider.transcribe(file, { language: wanted, signal });
    return { name: resolved.name, words: heard.words };
  } catch (err) {
    if (signal?.aborted) throw Object.assign(new Error('cancelled'), { killedBy: 'aborted' });
    console.warn(`[speech] ${resolved.name} could not listen to ${file}: ${err.message}`);
    return null;
  }
}

/**
 * Time the words of a text that was just spoken.
 * @param {string} text - As the clip holds it
 * @param {{ file: string, words: unknown }} spoken - What the engine made
 * @param {Object} from
 * @param {string} from.engine - The engine's id
 * @param {string} [from.language] - What was spoken: "en", "en-US"
 * @param {AbortSignal} [from.signal]
 * @param {Listen} [from.hear] - Injectable: the transcriber
 * @returns {Promise<Timed>}
 */
export async function timeWords(text, spoken, { engine, language = '', signal, hear = listen }) {
  const typed = typedWords(text);
  const own = ownWords(typed, spoken.words);
  if (own) return { words: own, provider: engine, note: '' };
  const duration = (await probe(spoken.file, { signal }))?.duration || 0;
  const heard = await hear(spoken.file, { language: language.split('-')[0], signal });
  const aligned = heard && alignHeard(typed, heard.words, duration);
  if (aligned) return { words: aligned, provider: `${heard.name}+text`, note: '' };
  const why = heard
    ? `what ${heard.name} heard is not this text`
    : 'this engine gives no word times and no transcriber is set up';
  const note = `The times of the words are spread by their length (${why})`;
  return { words: spreadWords(text, duration), provider: 'spread', note };
}

/**
 * What a take's sidecar says of its words.
 * @param {Timed} timed
 * @param {string} [language] - "en", "en-US"; '' when not known
 * @returns {Record<string, any>} A sidecar patch: `transcript`, `segments`,
 *   `language`, `transcriptProvider`, as the transcribe step writes them
 */
export function transcriptPatch(timed, language = '') {
  return {
    ...{ type: 'audio', transcript: timed.words, segments: sentencesOf(timed.words) },
    ...{ language: languageCode(language.split('-')[0]), transcriptProvider: timed.provider },
  };
}
