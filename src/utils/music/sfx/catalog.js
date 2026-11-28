/**
 * The sound effects, as a catalog: one-shots a video uses, each a tiny song
 * for NearEdit's own synth — so an effect is a music clip like any other:
 * placed, trimmed and edited with what exists, rendered by the server and
 * played in the page as the same samples.
 * Reference: docs/app-spec/MUSIC.md § Sound effects. Isomorphic and pure.
 * @module utils/music/sfx/catalog
 */

import { downer, riser, whoosh } from './air.js';
import { sting, swell } from './chords.js';
import { impact, pop, thud, tick } from './hits.js';
import { settingsOf } from './settings.js';
import { chime, shimmer, slide } from './tones.js';

/**
 * @typedef {'move'|'build'|'fall'|'hit'|'accent'|'phrase'} SfxKind - What an
 *   effect is for: something passing, building up to a moment, falling away
 *   from one, the moment itself, a small accent, a musical phrase
 * @typedef {(settings: import('./settings.js').SfxSettings) => import('./air.js').Built} Builder
 * @typedef {Object} Entry
 * @property {string} id
 * @property {string} label
 * @property {SfxKind} kind
 * @property {string} description
 * @property {Builder} build
 * @property {Readonly<Record<string, import('#utils/compose/params.js').ParamSpec>>} settings -
 *   The settings it honours, each with its range and default
 */

/** The kinds, in the order a menu groups them, with what each is called. */
export const SFX_KINDS = Object.freeze({
  move: 'Movement',
  build: 'Build-up',
  fall: 'Fall',
  hit: 'Hit',
  accent: 'Accent',
  phrase: 'Phrase',
});

/** @type {(value: number, min: number, max: number) => object} A length setting. */
const length = (value, min, max) => ({ length: { default: value, min, max } });
/** Settings by family: every effect has a pitch; most a brightness; tuned ones a key. */
const PLAIN = { pitch: {} };
const TONE = { ...PLAIN, brightness: {} };
const TUNED = { ...TONE, key: {}, scale: {} };

/**
 * @param {string} id
 * @param {string} label
 * @param {SfxKind} kind
 * @param {Builder} build
 * @param {object} settings
 * @param {string} description
 * @returns {Entry}
 */
const entry = (id, label, kind, build, settings, description) =>
  Object.freeze({ id, label, kind, description, build, settings: settingsOf(settings) });

/**
 * Every sound effect, in the order a menu shows them.
 * @type {readonly Entry[]}
 */
export const ENTRIES = Object.freeze([
  entry(
    'whoosh',
    'Whoosh',
    'move',
    whoosh,
    { ...length(0.8, 0.2, 4), ...TONE },
    'A band of air that sweeps past, left to right: a transition',
  ),
  entry(
    'riser',
    'Riser',
    'build',
    riser,
    { ...length(2, 0.5, 8), ...TUNED },
    'Air and a tone that climb and grow, then stop: into a moment',
  ),
  entry(
    'downer',
    'Downer',
    'fall',
    downer,
    { ...length(1.5, 0.4, 6), ...TUNED },
    'Starts open and falls away into a low tone: out of a moment',
  ),
  entry(
    'impact',
    'Impact',
    'hit',
    impact,
    { ...length(1.4, 0.5, 4), ...TUNED },
    'A low boom with a crack, in a large room: the moment itself',
  ),
  entry('thud', 'Thud', 'hit', thud, TONE, 'A small, dry, low knock: something lands'),
  entry('pop', 'Pop', 'accent', pop, PLAIN, 'A bubble: a clean tone that jumps up and is gone'),
  entry(
    'tick',
    'Tick',
    'accent',
    tick,
    TONE,
    'A few milliseconds of click: a letter, a step, a switch',
  ),
  entry(
    'chime',
    'Chime',
    'accent',
    chime,
    { ...length(2, 0.5, 5), ...TUNED },
    'A glass bell on the key note, its fifth above it, ringing out',
  ),
  entry(
    'shimmer',
    'Shimmer',
    'accent',
    shimmer,
    { ...length(0.9, 0.4, 3), ...TUNED },
    'Seven small bells running up the key, echoing: sparkle',
  ),
  entry(
    'swell',
    'Swell',
    'build',
    swell,
    { ...length(1.6, 0.5, 8), ...TUNED },
    'A chord of the key that fades in and is cut: into a scene',
  ),
  entry(
    'slide',
    'Slide',
    'move',
    slide,
    { ...length(0.11, 0.03, 0.4), ...TUNED },
    'One soft note that glides up into its pitch: something slides out',
  ),
  entry(
    'sting',
    'Sting',
    'phrase',
    sting,
    { ...length(1.4, 0.8, 3), ...TUNED },
    'A chord struck, a pad that blooms, three bells that climb: a brand in two seconds',
  ),
]);
