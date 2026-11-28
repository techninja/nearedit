/**
 * "Made from nothing" — a 25 second piece with no footage, no images and
 * no sound file: gradients, shapes, patterns, noise, particles and text,
 * moved by keyframes and finished with effects — and a score, sound
 * effects and an audio logo, all songs for NearEdit's own synth. Five
 * scenes, each in its own file under `scenes/`, and their sound
 * (`sound.js`), written with the same operations the editor uses.
 * @module examples/made-from-nothing/piece
 */

import { createEdl, createTrack, normalizeEdl } from '#utils/edl/index.js';
import { stage } from './kit.js';
import { effects } from './scenes/effects.js';
import { endCard } from './scenes/endCard.js';
import { opening } from './scenes/opening.js';
import { particles } from './scenes/particles.js';
import { shapes } from './scenes/shapes.js';
import { sound } from './sound.js';

/** Tracks, front-most first: [id, name]. */
const TRACKS = [
  ['title', 'Titles'],
  ['text', 'Captions'],
  ['fx', 'Particles'],
  ['s1', 'Shapes 1'],
  ['s2', 'Shapes 2'],
  ['s3', 'Shapes 3'],
  ['bgA', 'Background A'],
  ['bgB', 'Background B'],
];

/** The audio tracks: [id, name]. */
const SOUND = [
  ['music', 'Music'],
  ['sfx', 'Sound effects'],
  ['accents', 'Sound accents'],
];

/**
 * The scenes: where each begins, and what it is called.
 * @type {[number, string, (s: ReturnType<typeof stage>, at: number) => void][]}
 */
const SCENES = [
  [0, 'Opening', opening],
  [5, 'Shapes', shapes],
  [10, 'Particles', particles],
  [15, 'Effects', effects],
  [20, 'End card', endCard],
];

/**
 * Give every clip an id that says where it is, so building twice writes
 * the same file.
 * @param {import('#utils/edl/types.js').Edl} doc
 * @returns {import('#utils/edl/types.js').Edl}
 */
function nameClips(doc) {
  const tracks = doc.tracks.map((track) => ({
    ...track,
    clips: track.clips.map((clip, i) => ({ ...clip, clipId: `${track.trackId}_${i + 1}` })),
  }));
  return { ...doc, tracks };
}

/**
 * Build the document.
 * @returns {import('#utils/edl/types.js').Edl}
 */
export function buildPiece() {
  const tracks = [
    ...TRACKS.map(([trackId, name]) => createTrack('video', { trackId, name })),
    ...SOUND.map(([trackId, name]) => createTrack('audio', { trackId, name })),
  ];
  const s = stage(createEdl({ fps: 30, resolution: '1920x1080', tracks }));
  for (const [at, name, scene] of SCENES) {
    scene(s, at);
    // A marker where each scene begins: the score changes there.
    if (at) s.marker(at, name);
  }
  sound(s);
  return normalizeEdl(nameClips(normalizeEdl(s.doc())));
}
