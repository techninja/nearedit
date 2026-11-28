/**
 * The voices of the Kokoro model as people meet them: a name, a language
 * and an order — the best first. A voice's id says most of it: the first
 * letter is its language, the second whether it is a woman's or a man's
 * voice, the rest its name (`af_heart`). The grades are the model card's
 * own estimate of each voice (hexgrad/Kokoro-82M, VOICES.md).
 * @module api/speech/engines/kokoroVoices
 */

/** @typedef {import('./types.js').Voice} Voice */

/** Languages the built-in worker speaks, by the first letter of a voice, in the order shown. */
const LANGUAGES = Object.freeze({
  a: 'en-US',
  b: 'en-GB',
  e: 'es',
  f: 'fr-FR',
  h: 'hi',
  i: 'it',
  p: 'pt-BR',
});

/** The model card's grade of each English voice, and of the others it grades. */
const GRADES = Object.freeze({
  ...{ af_heart: 'A', af_bella: 'A-', af_nicole: 'B-', bf_emma: 'B-', ff_siwis: 'B-' },
  ...{ af_aoede: 'C+', af_kore: 'C+', af_sarah: 'C+', am_fenrir: 'C+', am_michael: 'C+' },
  ...{ am_puck: 'C+', af_alloy: 'C', af_nova: 'C', bf_isabella: 'C', bm_fable: 'C' },
  ...{ bm_george: 'C', hf_alpha: 'C', hf_beta: 'C', hm_omega: 'C', hm_psi: 'C', if_sara: 'C' },
  ...{ im_nicola: 'C', af_sky: 'C-', bm_lewis: 'D+', af_jessica: 'D', af_river: 'D' },
  ...{ am_echo: 'D', am_eric: 'D', am_liam: 'D', am_onyx: 'D', bf_alice: 'D', bf_lily: 'D' },
  ...{ bm_daniel: 'D', am_santa: 'D-', am_adam: 'F+' },
});
const ORDER = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F+', 'F'];

/**
 * @param {string} id - `af_heart`
 * @returns {Voice|null} null for an id that is not a voice this engine speaks
 */
export function kokoroVoice(id) {
  const match = /^([a-z])([fm])_([a-z0-9]+)$/.exec(id);
  const language = match && LANGUAGES[/** @type {keyof typeof LANGUAGES} */ (match[1])];
  if (!match || !language) return null;
  const name = match[3][0].toUpperCase() + match[3].slice(1);
  const gender = match[2] === 'f' ? 'female' : 'male';
  const grade = GRADES[/** @type {keyof typeof GRADES} */ (id)];
  return { id, name, language, gender, ...(grade && { grade }) };
}

/**
 * The voices of a voices file, for people.
 * @param {unknown} ids - As the worker's check lists them
 * @returns {Voice[]} By language — American English first — then by grade, then by name
 */
export function kokoroVoices(ids) {
  const languages = /** @type {string[]} */ (Object.values(LANGUAGES));
  const rank = (/** @type {Voice} */ voice) => {
    const grade = ORDER.indexOf(voice.grade || '');
    return languages.indexOf(voice.language) * 100 + (grade < 0 ? ORDER.length : grade);
  };
  return (Array.isArray(ids) ? ids : [])
    .map((id) => (typeof id === 'string' ? kokoroVoice(id) : null))
    .filter((voice) => voice !== null)
    .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}
