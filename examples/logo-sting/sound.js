/**
 * NearEdit's audio logo — the sound of the logo building itself, written
 * for NearEdit's own synth and in step with the opening's frames: the
 * playhead flies in and lands (a pass of air, a soft knock), the E's three
 * clips slide out (three notes, each gliding up into its pitch), the word
 * settles (a chord that blooms, a small bell when it is whole).
 *
 * The three notes are the mnemonic. Three candidates are written here; the
 * documents and `logo-sting.wav` hold `CHOSEN`.
 * @module examples/logo-sting/sound
 */

import { borrowed } from './soundKit.js';

/** Frames a second, as the opening and the wipe. */
const FPS = 30;

/**
 * The candidates: the notes of the three clips in the order they slide out
 * (top, middle, bottom), the chord the word settles on and the bell that
 * closes it — MIDI note numbers, in C major, the key of NearEdit's brand
 * kit — and the level that makes the candidates equally loud.
 * @type {Record<string, { name: string, notes: number[], chord: number[], bell: number,
 *   level: number, about: string }>}
 */
export const MNEMONICS = {
  rising: {
    name: 'Rising',
    notes: [67, 72, 76],
    chord: [48, 60, 64, 67],
    bell: 84,
    level: 1,
    about: 'G4 C5 E5 — the C major chord from its fifth up, low to high: three clips, one chord',
  },
  fifths: {
    name: 'Fifths',
    notes: [60, 67, 74],
    chord: [48, 55, 62, 67],
    bell: 79,
    level: 1.15,
    about: 'C4 G4 D5 — fifth on fifth, neither major nor minor: open, wide, a little technical',
  },
  lengths: {
    name: 'Lengths',
    notes: [76, 79, 72],
    chord: [48, 60, 64, 67],
    bell: 84,
    level: 1,
    about:
      'E5 G5 C5 — each clip’s length is its pitch (the shortest the highest), so the last, ' +
      'longest clip lands on the key note',
  },
};

/** The mnemonic the example's documents and `logo-sting.wav` hold. */
export const CHOSEN = 'rising';

/** The opening's sound, in frames of the opening (`opening.js` § AT). */
export const LOGO_SOUND = {
  from: 6, // the playhead starts to move: the song starts here
  lands: 21, // … and is all but at rest
  clips: [24, 28, 32], // each clip starts to slide out
  word: 34, // the letters start to settle
  whole: 48, // … and the word is whole
  frames: 102, // length of the song: to the end of the opening
};
/** Tempo at which a sixteenth note is four frames: the clips are a sixteenth apart. */
const BPM = 112.5;

/**
 * The audio logo as a song: one bar of four beats, then the ring-out.
 * @param {string} [which] - A key of `MNEMONICS`
 * @returns {Record<string, any>} A song for a music clip that starts on
 *   frame `LOGO_SOUND.from` of the opening
 */
export function logoSong(which = CHOSEN) {
  const { notes, chord, bell, level } = MNEMONICS[which];
  const { from, lands, clips, word, whole, frames } = LOGO_SOUND;
  const beat = (/** @type {number} */ frame) => ((frame - from) * BPM) / (60 * FPS);
  const bar = (4 * 60) / BPM;
  return {
    ...{ bpm: BPM, beatsPerBar: 4, bars: 1, key: 'C', scale: 'major' },
    tail: Math.round((frames / FPS - bar) * 1e4) / 1e4,
    master: { volume: level, reverb: { size: 0.6, decay: 0.5 } },
    parts: [
      // The playhead: a pass of air while it flies in, a knock as it lands.
      ...borrowed('whoosh', { length: 0.5, brightness: 0.4 }, { at: 0, bpm: BPM, gain: 0.6 }),
      ...borrowed('thud', {}, { at: beat(lands), bpm: BPM, gain: 0.8 }),
      {
        // The three clips: each note glides up into its pitch as its clip slides out.
        ...{ kind: 'synth', name: 'Clips', preset: 'keys', bars: 1, volume: 0.9, reverb: 0.3 },
        params: { pitchEnv: -3, pitchTime: 0.14, release: 0.7 },
        notes: notes.map((pitch, i) => [beat(clips[i]), 1.4, pitch, 0.78 + 0.08 * i]),
      },
      {
        ...{ kind: 'synth', name: 'Glint', preset: 'bell', bars: 1, volume: 0.28, reverb: 0.4 },
        params: { pitchEnv: -3, pitchTime: 0.14, decay: 1.2 },
        notes: notes.map((pitch, i) => [beat(clips[i]), 1, pitch + 12, 0.6 + 0.1 * i]),
      },
      {
        // The word: a chord that blooms while the letters settle, and rings out.
        ...{ kind: 'synth', name: 'Word', preset: 'pad', bars: 1, volume: 0.42, reverb: 0.4 },
        params: { attack: 0.45, release: 1.3 },
        notes: chord.map((pitch) => [beat(word), 4 - beat(word), pitch, 0.7]),
      },
      {
        ...{ kind: 'synth', name: 'Bell', preset: 'bell', bars: 1, volume: 0.5, reverb: 0.5 },
        notes: [[beat(whole), 1, bell, 0.6]],
      },
    ],
  };
}

/**
 * The sound of the logo wipe: a whoosh that is loudest on the cut, a knock
 * as the three clips cover the frame — its body — and the mnemonic's three
 * notes, quick and quiet, as they land.
 * @param {{ frames: number, covered: number[], cut: number }} wipe - `WIPE` of `wipe.js`
 * @param {string} [which] - A key of `MNEMONICS`
 * @returns {Record<string, any>} A song for a music clip that starts with the wipe
 */
export function wipeSong(wipe, which = CHOSEN) {
  const { notes } = MNEMONICS[which];
  const [covered] = wipe.covered;
  // Three beats to the bar, a bar as long as the wipe: a beat is twelve frames.
  const bpm = (3 * 60 * FPS) / wipe.frames;
  const beat = (/** @type {number} */ frame) => (frame * bpm) / (60 * FPS);
  return {
    ...{ bpm, beatsPerBar: 3, bars: 1, key: 'C', scale: 'major', tail: 0.4 },
    master: { volume: 1, reverb: { size: 0.5, decay: 0.4 } },
    parts: [
      // Loudest half-way through its length: twice the time to the cut.
      ...borrowed('whoosh', { length: (2 * wipe.cut) / FPS, brightness: 0.6 }, { at: 0, bpm }),
      ...borrowed('thud', { pitch: -5 }, { at: beat(covered), bpm, gain: 1.1 }),
      {
        ...{ kind: 'synth', name: 'Clips', preset: 'pluck', bars: 1, volume: 0.45, reverb: 0.3 },
        notes: notes.map((pitch, i) => [beat(covered - 4 + i * 2), 0.4, pitch, 0.6 + 0.1 * i]),
      },
    ],
  };
}
