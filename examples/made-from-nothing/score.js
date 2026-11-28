/**
 * The score of "Made from nothing": written by the same rules the
 * director's Score action uses — a tempo at which the music is a whole
 * number of bars and the scene changes fall on bar lines, sections that
 * begin on those changes, every note by rule from a seed — and laid under
 * the piece as one music clip. Nothing here is special to the example:
 * `fitTempo`, `layoutSections` and `generateSong` are the director's own.
 * @module examples/made-from-nothing/score
 */

import { fitTempo } from '#utils/director/score/fit.js';
import { generateSong } from '#utils/director/score/generate.js';
import { layoutSections } from '#utils/director/score/sections.js';
import { getStyle } from '#utils/director/score/styles.js';

/**
 * What the music is like. It is written for the first 22.5 seconds: its
 * last bar is its final chord, struck as the end card arrives at 20 s and
 * left to ring under the name. A minor — the notes of C major, the key
 * of NearEdit's audio logo, which sounds over that chord.
 */
export const SCORE = {
  ...{ style: 'synthwave', key: 'A', energy: 0.55, seed: 3 },
  ...{ seconds: 22.5, volume: 0.7, fadeIn: 0.4, fadeOut: 2.5 },
};

/**
 * Write the score.
 * @param {{ time: number, label: string }[]} markers - The scene changes
 *   of the piece: where the music should change
 * @returns {{ song: Record<string, any>, bars: number, bpm: number,
 *   sections: import('#utils/director/score/sections.js').Section[] }}
 */
export function writeScore(markers) {
  const style = getStyle(SCORE.style);
  const { energy, seconds } = SCORE;
  // A marker is the weightiest turning point there is: a section begins on it.
  const points = markers
    .filter((marker) => marker.time > 0.5 && marker.time < seconds - 0.5)
    .map((marker) => ({ time: marker.time, weight: 3, label: marker.label }));
  const fit = fitTempo(seconds, style, { energy, points });
  const barSeconds = (fit.beatsPerBar * 60) / fit.bpm;
  const sections = layoutSections({ bars: fit.bars, barSeconds, points, energy });
  const { song } = generateSong({
    ...{ style, bpm: fit.bpm, bars: fit.bars, sections },
    ...{ seed: SCORE.seed, key: SCORE.key, rest: fit.rest },
  });
  return { song, bars: fit.bars, bpm: fit.bpm, sections };
}
