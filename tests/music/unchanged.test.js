/**
 * The engine still plays yesterday's songs the same. A rendering is found
 * again by the key of its song, and a document keeps the sound it was made
 * with only as long as the engine does not change what a song means — so
 * the samples of every preset, every kit and five whole arrangements are
 * pinned here by their fingerprint, with the key their rendering has.
 *
 * These fingerprints were taken before the pitch envelope and the sound
 * effects were added, and have not changed since. A change that makes the
 * engine play an existing song differently fails here; when that is meant,
 * raise `ENGINE_VERSION` (every rendering is then stale) and pin again.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eightParts } from '../../src/utils/music/engine/testSongs.js';
import {
  DRUM_NAMES,
  ENGINE_VERSION,
  KITS,
  PRESETS,
  renderSong,
  songKey,
} from '../../src/utils/music/index.js';
import { sha256 } from '../../src/utils/web/sha256.js';
import { SONGS } from './songs.js';

/** Eight notes over a bar: low and high, short and long, soft and hard, some at once. */
const NOTES = [
  [0, 1.5, 48, 0.9],
  [0.5, 1, 60, 0.7],
  [1, 2, 64, 0.8],
  [1, 0.25, 67, 1],
  [2, 0.5, 72, 0.5],
  [2.5, 1.5, 55, 0.6],
  [3, 0.9, 36, 0.9],
  [3.5, 0.5, 84, 0.4],
];

/** A preset alone, in the reverb and the delay. */
const presetSong = (preset) => ({
  ...{ bpm: 110, bars: 2, tail: 2 },
  parts: [{ kind: 'synth', preset, bars: 1, notes: NOTES, reverb: 0.3, delay: 0.2 }],
});

/** Every drum of a kit, each on steps of its own. */
function kitSong(kit) {
  const lanes = {};
  DRUM_NAMES.forEach((name, i) => {
    lanes[name] = Array.from({ length: 16 }, (_, step) => {
      if ((step + i * 3) % 5 === 0) return 'X';
      if ((step + i) % 7 === 0) return 'o';
      return (step * 3 + i) % 11 === 0 ? 'x' : '.';
    }).join('');
  });
  const part = { kind: 'drums', kit, steps: 16, bars: 1, lanes, reverb: 0.2 };
  return { bpm: 100, bars: 2, tail: 2, parts: [part] };
}

/** What each song was, at engine version 1: frames, fingerprint of its samples, key. */
const PINNED = [
  ['bass presets, 808', 432000, '00b459eef9c97461ba269424', 'a380db8d3273cb24f37d'],
  ['keys presets, 909, swung', 576000, '06310cf27f1808c83f88a8bc', '756246c10b856cb57631'],
  ['pad presets, acoustic, in seven', 388800, '98821ff9160810d4d44e3457', '333709cbc69d71eefa20'],
  [
    'lead presets, lo-fi, stolen voices',
    322286,
    '55dac706c526f2ec642f73b3',
    'bf51b20b768d23bb3248',
  ],
  ['eight parts', 288000, '3a7747cafc101740c91c1346', '15e736f92ae070a2932e'],
  ['preset bass', 305455, '1fdd4545ca23145d66423d95', '005a8a66f7d5fef05b2d'],
  ['preset sub', 305455, '738d2ec609a33073444a848c', '526885bc3c7752a3e5f0'],
  ['preset acid', 305455, '34b42ff591a01bcdaf84a9c5', '97097cb5466f079484d5'],
  ['preset pluck', 305455, '6bbb219d15c3c25962ef0a60', '26fb9206b263ff6dddec'],
  ['preset keys', 305455, '37c9861b9e7b1e5080003b95', '323b9c05f4a3777292f5'],
  ['preset organ', 305455, '7e1bb5f8876f6349ae28d27b', '401e7e0bdf6bbd488d0d'],
  ['preset pad', 305455, '8ba344a3cb6e984a6f7fe20f', '07a3537bf24575aa724e'],
  ['preset strings', 305455, '6c9b273a26375fe52d9b0f03', '8ef0df4d795de45edcf1'],
  ['preset lead', 305455, 'ae66373fd918324c50e2be28', '496831a7e6a531aa629f'],
  ['preset bell', 305455, 'cce6525d50eb09a973d62c7b', '65f3e21e2ee31a24558f'],
  ['preset arp', 305455, 'cc65941ddfce7584370b751a', '064dfc2660306d9e140c'],
  ['kit 808', 326400, 'eedcab4f7a16d9a5dd750e88', '0e4c2b4ab6badd66dc84'],
  ['kit 909', 326400, '1a927a1b4dc3e176c279ab50', 'bbe650c77df4c8bdca74'],
  ['kit acoustic', 326400, 'ac6e49dc8a04730b072bd543', 'db84bf3d27fada1dcf08'],
  ['kit lofi', 326400, 'b7d42b400327a069c1201c84', 'e3a0b1186c60dc5ba826'],
];

/** @param {string} name @returns {any} The song a pinned name stands for */
function songOf(name) {
  if (name.startsWith('preset ')) return presetSong(name.slice(7));
  if (name.startsWith('kit ')) return kitSong(name.slice(4));
  return name === 'eight parts' ? eightParts(2) : SONGS[name];
}

describe('existing sounds are unchanged', () => {
  it('pins every preset and every kit', () => {
    const pinned = PINNED.map(([name]) => name);
    for (const preset of Object.keys(PRESETS)) assert.ok(pinned.includes(`preset ${preset}`));
    for (const kit of Object.keys(KITS)) assert.ok(pinned.includes(`kit ${kit}`));
    assert.equal(ENGINE_VERSION, 1, 'the fingerprints below are those of engine version 1');
  });

  for (const [name, frames, print, key] of PINNED) {
    it(`${name}: the same samples, the same key`, () => {
      const song = songOf(name);
      const samples = renderSong(song);
      assert.equal(samples.length / 2, frames);
      assert.equal(sha256(new Uint8Array(samples.buffer)).slice(0, 24), print, 'every sample');
      assert.equal(songKey(song), key, 'and the rendering is found under the same key');
    });
  }
});
