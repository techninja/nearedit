/**
 * The voices of a speech engine as a list a person can read: by language,
 * each language by its name ("American English" for `en-US`) in the order
 * the engine lists them. Pure and isomorphic.
 * @module utils/generateUi/voices
 */

/** @typedef {{ id: string, name: string, language: string }} Voice */

/**
 * What a language is called. An engine names it by its tag (`en-US`), or
 * in words of its own, which are kept.
 * @param {string} language
 * @returns {string} '' for a voice that names none
 */
export function languageName(language) {
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language)) return language || '';
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(language) || language;
  } catch {
    return language; // a tag this browser does not know: shown as it is
  }
}

/**
 * @param {Voice[]} voices
 * @returns {{ language: string, voices: Voice[] }[]} One group a language,
 *   in the order each language first appears
 */
export function voiceGroups(voices) {
  /** @type {Map<string, Voice[]>} */
  const groups = new Map();
  for (const voice of voices) {
    const language = languageName(voice.language) || 'Other voices';
    groups.set(language, [...(groups.get(language) || []), voice]);
  }
  return [...groups].map(([language, list]) => ({ language, voices: list }));
}
