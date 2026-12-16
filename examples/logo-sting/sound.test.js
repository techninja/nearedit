import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeEdl } from '#utils/edl/index.js';
import { RATE, db, level, play } from '#utils/music/engine/testkit.js';
import { spectrum } from '#utils/music/engine/testkitSpectrum.js';
import {
  beatSeconds,
  noteName,
  normalizeSong,
  songSeconds,
  validateSong,
} from '#utils/music/index.js';
import { documents, logoWav } from './build.js';
import { OPENING_SECONDS } from './opening.js';
import { CHOSEN, LOGO_SOUND, MNEMONICS, logoSong, wipeSong } from './sound.js';
import { WIPE, WIPE_SECONDS } from './wipe.js';

const FPS = 30;
const built = documents();
/** Seconds into the audio logo's song at which a frame of the opening falls. */
const at = (/** @type {number} */ frame) => (frame - LOGO_SOUND.from) / FPS;

/**
 * When a sound first reaches a share of its loudest in a band of
 * frequencies, looked for in steps of 2.5 ms.
 */
function onsetIn(mono, [low, high], from, to, share = 0.3) {
  const size = 1024;
  const energy = [];
  for (let time = from; time < to; time += 0.0025) {
    const bins = spectrum(mono, time - size / RATE / 2, size);
    let sum = 0;
    for (let i = Math.ceil((low * size) / RATE); i <= (high * size) / RATE; i++)
      sum += bins[i] ** 2;
    energy.push(sum);
  }
  const first = energy.findIndex((value) => value >= Math.max(...energy) * share);
  return from + first * 0.0025;
}

describe('the audio logo', () => {
  const song = normalizeSong(logoSong());
  const part = (/** @type {string} */ name) => song.parts.find((one) => one.name === name);

  it('is a valid song as long as the opening has left when the playhead starts to move', () => {
    assert.deepEqual(validateSong(logoSong()).problems, []);
    assert.ok(Math.abs(songSeconds(song) - LOGO_SOUND.frames / FPS) < 1e-3);
    assert.equal(LOGO_SOUND.from + LOGO_SOUND.frames, OPENING_SECONDS * FPS);
    assert.deepEqual([song.key, song.scale], ['C', 'major'], 'the key of NearEdit’s brand kit');
  });

  it('is written on the opening’s frames: the knock, the three notes, the chord, the bell', () => {
    const starts = (/** @type {string} */ name) =>
      part(name).notes.map((note) => beatSeconds(song, note[0]));
    const frames = (/** @type {number[]} */ seconds) =>
      seconds.map((time) => Math.round((time * FPS + LOGO_SOUND.from) * 1e4) / 1e4);
    assert.deepEqual(frames(starts('Knock')), [LOGO_SOUND.lands], 'the playhead lands');
    assert.deepEqual(frames(starts('Clips')), LOGO_SOUND.clips, 'each clip starts to slide out');
    assert.deepEqual(frames(starts('Glint')), LOGO_SOUND.clips);
    assert.deepEqual([...new Set(frames(starts('Word')))], [LOGO_SOUND.word], 'the letters settle');
    assert.deepEqual(frames(starts('Bell')), [LOGO_SOUND.whole], 'the word is whole');
    assert.deepEqual(frames(starts('Air left')), [LOGO_SOUND.from], 'the playhead starts to move');
    // The frames are the opening's own: its clips slide out on 24, 28 and 32.
    const slides = built['opening.json'].tracks
      .filter((track) => track.name.startsWith('Clip '))
      .map((track) => track.clips[0].keyframes['generator.params.offsetX'][0].t * FPS);
    assert.deepEqual(slides.map(Math.round), LOGO_SOUND.clips);
  });

  it('sounds on those frames: each note is heard within a frame of its clip', () => {
    const { mono } = play(song);
    const { notes } = MNEMONICS[CHOSEN];
    const lines = [];
    notes.forEach((pitch, i) => {
      // From where its glide starts, three semitones under it, to just above the note.
      const hertz = 440 * 2 ** ((pitch - 69) / 12);
      const wanted = at(LOGO_SOUND.clips[i]);
      const heard = onsetIn(mono, [hertz * 0.82, hertz * 1.03], wanted - 0.1, wanted + 0.15);
      lines.push(`${noteName(pitch)} ${((heard - wanted) * 1000).toFixed(0)} ms`);
      assert.ok(Math.abs(heard - wanted) < 1 / FPS, `${noteName(pitch)}: ${heard} for ${wanted}`);
    });
    const knock = onsetIn(mono, [50, 220], at(LOGO_SOUND.lands) - 0.1, at(LOGO_SOUND.lands) + 0.1);
    assert.ok(Math.abs(knock - at(LOGO_SOUND.lands)) < 1 / FPS, `the knock at ${knock}`);
    console.log(
      `    after its frame: knock ${((knock - at(LOGO_SOUND.lands)) * 1000).toFixed(0)} ms, ${lines.join(', ')}`,
    );
  });

  it('is a mnemonic: three notes in a second, then it rings out — no clipping, no click', () => {
    const { left, right, mono } = play(song);
    const [first, , last] = LOGO_SOUND.clips;
    assert.ok((LOGO_SOUND.whole - LOGO_SOUND.lands) / FPS <= 1, 'knock to bell in a second');
    assert.ok((last - first) / FPS < 0.3, 'the three notes are one gesture');
    const peak = Math.max(level(left).peak, level(right).peak);
    assert.ok(db(peak) < -3 && db(peak) > -12, `peak ${db(peak).toFixed(1)} dBFS`);
    assert.ok(Math.abs(mono[0]) < 1e-3 && level(mono, songSeconds(song) - 0.1).peak < 0.01);
    // The ring-out: two seconds after the bell it is 30 dB down.
    const loud = level(mono, at(LOGO_SOUND.clips[2]), at(LOGO_SOUND.whole)).rms;
    assert.ok(db(loud) - db(level(mono, 3.1, 3.35).rms) > 30);
  });

  it('has three candidates that differ in their notes, each a valid song, equally long', () => {
    const ids = Object.keys(MNEMONICS);
    assert.deepEqual(ids, ['rising', 'fifths', 'lengths']);
    assert.ok(ids.includes(CHOSEN));
    assert.equal(new Set(ids.map((id) => MNEMONICS[id].notes.join())).size, 3);
    for (const id of ids) {
      assert.deepEqual(validateSong(logoSong(id)).problems, [], id);
      assert.equal(songSeconds(logoSong(id)), songSeconds(song), id);
      assert.equal(MNEMONICS[id].notes.length, 3, 'three clips, three notes');
      assert.ok(MNEMONICS[id].about.length > 20);
    }
    assert.deepEqual(MNEMONICS.rising.notes.map(noteName), ['G4', 'C5', 'E5'], 'low to high');
  });

  it('is in the documents, and `logo-sting.wav` is the engine’s rendering of it', () => {
    for (const name of ['opening.json', 'opening-tall.json']) {
      const [clip] = normalizeEdl(built[name]).tracks.at(-1).clips;
      assert.deepEqual(clip.music.song, song, name);
      assert.deepEqual(
        [clip.label, clip.timelineStart, clip.timelineEnd],
        ['Audio logo', LOGO_SOUND.from / FPS, OPENING_SECONDS],
      );
    }
    const saved = readFileSync(new URL('./logo-sting.wav', import.meta.url));
    assert.ok(Buffer.from(logoWav()).equals(saved), 'run build.js after changing the sound');
    assert.equal(saved.length, 44 + Math.round(songSeconds(song) * 48000) * 4);
  });
});

describe('the sound of the logo wipe', () => {
  const song = normalizeSong(wipeSong(WIPE));

  it('is loudest on the cut, with a knock as the frame is covered', () => {
    assert.deepEqual(validateSong(wipeSong(WIPE)).problems, []);
    const { mono } = play(song);
    let best = { time: 0, rms: 0 };
    for (let time = 0; time < WIPE_SECONDS; time += 0.005) {
      const { rms } = level(mono, time, time + 0.1);
      if (rms > best.rms) best = { time: time + 0.05, rms };
    }
    const cut = WIPE.cut / FPS;
    assert.ok(Math.abs(best.time - cut) < 2.5 / FPS, `loudest at ${best.time}, the cut at ${cut}`);
    const knock = onsetIn(
      mono,
      [40, 160],
      WIPE.covered[0] / FPS - 0.1,
      WIPE.covered[0] / FPS + 0.1,
    );
    assert.ok(Math.abs(knock - WIPE.covered[0] / FPS) < 1 / FPS, `the knock at ${knock}`);
    // By the time the picture ends it has all but died away: the clip cuts off nothing.
    assert.ok(db(best.rms) - db(level(mono, WIPE_SECONDS - 0.05, WIPE_SECONDS + 0.05).rms) > 30);
  });

  it('is in the documents, ending with the picture', () => {
    for (const name of ['wipe.json', 'wipe-tall.json']) {
      const [clip] = normalizeEdl(built[name]).tracks.at(-1).clips;
      assert.deepEqual(clip.music.song, song, name);
      assert.deepEqual(
        [clip.timelineStart, clip.timelineEnd, clip.fadeOut],
        [0, WIPE_SECONDS, 0.1],
      );
    }
  });
});
