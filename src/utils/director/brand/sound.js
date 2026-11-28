/**
 * The key of a brand: what a kit's `sound` tokens give everything that is
 * tuned — the sound effects of a motion piece, the sting under an intro.
 * Isomorphic and pure.
 * @module utils/director/brand/sound
 */

import { KEY_NAMES } from '#utils/music/theory/names.js';
import { SCALES } from '#utils/music/theory/scales.js';

/** The key of a kit that names none that exists. */
export const DEFAULT_SOUND = Object.freeze({ key: 'C', scale: 'major' });

/**
 * @param {{ tokens?: Record<string, any> } | null | undefined} kit - An effective kit
 * @returns {{ key: string, scale: string }} Always a key and a scale the synth knows
 */
export function kitSound(kit) {
  const sound = kit?.tokens?.sound || {};
  return {
    key: KEY_NAMES.includes(sound.key) ? sound.key : DEFAULT_SOUND.key,
    scale: Object.hasOwn(SCALES, sound.scale) ? sound.scale : DEFAULT_SOUND.scale,
  };
}
