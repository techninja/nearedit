/**
 * What the connected generators can make, read from the server's answer
 * (`Connected`): the presets of a kind, whether a description can be made
 * now — and when not, why, in the server's words — and which preset can
 * animate a picture. Pure and isomorphic.
 * @module utils/generateUi/can
 */

/** @typedef {import('./state.js').Connected} Connected */

/**
 * @typedef {Object} Maker
 * @property {boolean} available - Something connected can make it now
 * @property {string} reason - Why not, in the server's words; '' when it can
 * @property {any} preset - The preset that would be used; null for speech
 *   and when there is none
 */

/** What each kind is called in the interface. */
export const KIND_WORDS = Object.freeze({
  image: { noun: 'picture', title: 'Generated picture', icon: 'image' },
  video: { noun: 'clip', title: 'Generated clip', icon: 'film' },
  speech: { noun: 'narration', title: 'Narration', icon: 'mic' },
});

/** The setup guide a person is pointed to. */
export const SETUP_GUIDE = 'docs/app-spec/GENERATE-SETUP.md';

/**
 * @param {string} kind
 * @returns {{ noun: string, title: string, icon: string }}
 */
export const wordsOf = (kind) => KIND_WORDS[kind] || KIND_WORDS.image;

/**
 * The presets of a kind, the usable ones first.
 * @param {Connected} connected
 * @param {string} kind - `image` or `video`
 * @returns {any[]}
 */
export function presetsOf(connected, kind) {
  const mine = (connected?.presets || []).filter((preset) => preset.kind === kind);
  return [...mine.filter((p) => p.available), ...mine.filter((p) => !p.available)];
}

/**
 * @param {Connected} connected
 * @param {string} id
 * @returns {any} The preset of that id, or null
 */
export const presetOf = (connected, id) =>
  (connected?.presets || []).find((preset) => preset.id === id) || null;

/**
 * What would make a description, and whether it can now.
 * @param {Connected} connected
 * @param {{ kind?: string, preset?: string }} generate - A block or a description
 * @returns {Maker}
 */
export function makerFor(connected, generate) {
  const kind = generate?.kind || 'image';
  if (!connected?.known) return { available: false, reason: connected?.error || '', preset: null };
  if (kind === 'speech') {
    const { available, reason } = connected.speech;
    return { available, reason: available ? '' : reason, preset: null };
  }
  const named = generate?.preset || '';
  if (named) {
    const preset = presetOf(connected, named);
    if (!preset)
      return {
        ...{ available: false, preset: null },
        reason: `The preset “${named}” is not on this server`,
      };
    return { available: preset.available, reason: preset.available ? '' : preset.reason, preset };
  }
  const first = presetOf(connected, connected.defaults[kind]);
  if (first) return { available: true, reason: '', preset: first };
  const [any] = presetsOf(connected, kind);
  const reason =
    any?.reason ||
    `No preset makes a ${wordsOf(kind).noun === 'clip' ? 'video' : 'picture'} — see GENERATE-SETUP.md`;
  return { available: false, reason, preset: any || null };
}

/**
 * @param {any} preset
 * @returns {boolean} True for a preset that begins from a picture (image-to-video)
 */
export const takesStart = (preset) =>
  Array.isArray(preset?.inputs) && preset.inputs.includes('start');

/**
 * The preset to name for a new clip that names none. The server would
 * take the first usable one of the kind — which, for a clip, may be one
 * that begins from a picture the clip does not have. So a new clip without
 * a start picture names the first connected preset that needs none.
 * @param {Connected} connected
 * @param {string} kind
 * @returns {string} A preset id; '' to let the server choose
 */
export function presetForNew(connected, kind) {
  if (kind !== 'video') return '';
  const usable = presetsOf(connected, kind).filter((preset) => preset.available);
  const fromWords = usable.find((preset) => !takesStart(preset));
  return fromWords && takesStart(usable[0]) ? fromWords.id : '';
}

/**
 * @param {Connected} connected
 * @returns {any} The first connected preset that turns a picture into a video; null for none
 */
export const animator = (connected) =>
  presetsOf(connected, 'video').find((preset) => preset.available && takesStart(preset)) || null;
