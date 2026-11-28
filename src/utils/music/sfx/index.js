/**
 * Sound effects from the synth: whoosh, riser, impact, pop … as tiny songs.
 * `SFX` lists them; `sfxSong(id, settings)` writes one. An effect is a
 * music clip like any other — nothing is installed, nothing is a sample,
 * and the page and the server play the same samples.
 * Reference: docs/app-spec/MUSIC.md § Sound effects. Isomorphic and pure.
 * @module utils/music/sfx
 */

import { normalizeSong } from '#utils/music/normalize.js';
import { songSeconds } from '#utils/music/timing.js';
import { ENTRIES } from './catalog.js';
import { readSettings } from './settings.js';

export { SFX_KINDS } from './catalog.js';
export { SFX_SETTINGS } from './settings.js';

/** @typedef {import('./settings.js').SfxSettings} SfxSettings */

/**
 * What a clip that is a sound effect is marked with (`clip.intent`), so it
 * is not taken for the music of a timeline — the bed a cut is synced to.
 */
export const SFX_INTENT = 'sfx';

/**
 * @typedef {Object} Sfx
 * @property {string} id
 * @property {string} label
 * @property {import('./catalog.js').SfxKind} kind
 * @property {string} description
 * @property {number} seconds - Its usual length: the whole song at its defaults
 * @property {number} moment - Seconds into it, at its defaults, at which it
 *   is at its point: where a hit lands, a whoosh is loudest, a riser ends
 * @property {Readonly<Record<string, import('#utils/compose/params.js').ParamSpec>>} settings -
 *   The settings it honours (`length`, `pitch`, `brightness`, `key`,
 *   `scale`), each with its range and default
 */

/** @param {string} id @returns {import('./catalog.js').Entry|undefined} */
const entryOf = (id) => ENTRIES.find((entry) => entry.id === id);

/**
 * Build an effect.
 * @param {string} id
 * @param {Partial<SfxSettings>} [settings]
 * @returns {import('./air.js').Built|null} null for an unknown effect
 */
function build(id, settings) {
  const entry = entryOf(id);
  return entry ? entry.build(readSettings(settings, entry.settings)) : null;
}

/**
 * The catalog: every effect with its usual length and its settings.
 * @type {readonly Sfx[]}
 */
export const SFX = Object.freeze(
  ENTRIES.map(({ id, label, kind, description, settings }) => {
    const usual = build(id, {});
    const seconds = Math.round(songSeconds(usual.song) * 1000) / 1000;
    return Object.freeze({ id, label, kind, description, seconds, moment: usual.moment, settings });
  }),
);

/**
 * @param {string} id
 * @returns {Sfx|undefined}
 */
export const sfxOf = (id) => SFX.find((effect) => effect.id === id);

/**
 * The song of a sound effect.
 * @param {string} id - An effect of `SFX`
 * @param {Partial<SfxSettings>} [settings] - What differs from the effect's
 *   defaults; anything unusable or out of range is brought inside it
 * @returns {import('#utils/music/types.js').Song|null} A normalised song —
 *   what a music clip holds; null for an unknown effect
 */
export function sfxSong(id, settings) {
  const built = build(id, settings);
  return built ? normalizeSong(built.song) : null;
}

/**
 * Where an effect is at its point: the moment a hit lands (0), a whoosh is
 * loudest (half its length), a riser or a swell ends (its length). Put the
 * clip this long before the frame the effect is for.
 * @param {string} id
 * @param {Partial<SfxSettings>} [settings]
 * @returns {number} Seconds from the start of the song; 0 for an unknown effect
 */
export function sfxMoment(id, settings) {
  return build(id, settings)?.moment ?? 0;
}
