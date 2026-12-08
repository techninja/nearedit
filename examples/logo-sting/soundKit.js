/**
 * Small helpers for writing a sound into a timeline by hand: the parts of
 * a catalog effect moved into a song of one's own, and an audio track that
 * holds one music clip.
 * @module examples/logo-sting/soundKit
 */

import { sfxSong } from '#utils/music/index.js';

/**
 * The parts of a catalog effect, moved into another song: their notes
 * re-timed to its tempo and started at a beat of it.
 * @param {string} effect - An id of `SFX`
 * @param {Record<string, any>} settings
 * @param {{ at: number, bpm: number, gain?: number }} place - `at` in beats
 * @returns {Record<string, any>[]}
 */
export function borrowed(effect, settings, { at, bpm, gain = 1 }) {
  const song = sfxSong(effect, settings);
  const pace = bpm / song.bpm;
  return song.parts.map((part) => {
    const { name, kind, preset, params, pan, reverb } = /** @type {any} */ (part);
    const notes = /** @type {any} */ (part).notes.map(
      (/** @type {number[]} */ [beat, length, pitch, velocity]) => [
        Math.round((at + beat * pace) * 1e4) / 1e4,
        Math.round(length * pace * 1e4) / 1e4,
        pitch,
        velocity,
      ],
    );
    const volume = Math.round(Math.min(1.5, part.volume * song.master.volume * gain) * 100) / 100;
    return { kind, name, preset, params, volume, pan, reverb, bars: 1, notes };
  });
}

/**
 * An audio track holding one music clip.
 * @param {string} name
 * @param {[number, number]} span - Seconds: where the clip starts and ends
 * @param {Record<string, any>} song
 * @param {Record<string, any>} [clip] - Other fields: a fade
 * @returns {Record<string, any>}
 */
export function soundTrack(name, [timelineStart, timelineEnd], song, clip = {}) {
  const fields = { label: name, timelineStart, timelineEnd, intent: 'sfx', ...clip };
  return { type: 'audio', name, clips: [{ ...fields, music: { song } }] };
}
