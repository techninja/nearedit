import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { noteHz } from '#utils/music/engine/math.js';
import { createRenderer, renderSong } from '#utils/music/engine/renderer.js';
import { db, hash } from '#utils/music/engine/testkit.js';
import { cents, partial, spectrum } from '#utils/music/engine/testkitSpectrum.js';
import { normalizeSong } from '#utils/music/normalize.js';
import { songSeconds } from '#utils/music/timing.js';
import { validateSong } from '#utils/music/validate.js';
import { SFX, SFX_KINDS, SFX_SETTINGS, sfxMoment, sfxOf, sfxSong } from './index.js';
import { shapeOf, unlike } from './testkit.js';

/** The limiter's ceiling: −1 dBFS. */
const CEILING = 0.8913;
const shapes = new Map(SFX.map((effect) => [effect.id, shapeOf(sfxSong(effect.id))]));

describe('the catalog of sound effects', () => {
  it('lists eight to twelve effects, each with a name, a kind, a length and its settings', () => {
    assert.ok(SFX.length >= 8 && SFX.length <= 12, `${SFX.length} effects`);
    assert.equal(new Set(SFX.map((effect) => effect.id)).size, SFX.length);
    for (const effect of SFX) {
      assert.match(effect.id, /^[a-z]+$/);
      assert.ok(effect.label && effect.description.length > 20, effect.id);
      assert.ok(Object.hasOwn(SFX_KINDS, effect.kind), `${effect.id}: ${effect.kind}`);
      assert.equal(effect.seconds, Math.round(songSeconds(sfxSong(effect.id)) * 1000) / 1000);
      assert.ok(effect.seconds >= 0.5 && effect.seconds <= 4, `${effect.id}: ${effect.seconds} s`);
      assert.equal(effect.moment, sfxMoment(effect.id));
      assert.ok(Object.hasOwn(effect.settings, 'pitch'), `${effect.id} has a pitch`);
      for (const [name, spec] of Object.entries(effect.settings)) {
        assert.ok(Object.hasOwn(SFX_SETTINGS, name), `${effect.id}.${name}`);
        assert.equal(spec.type, SFX_SETTINGS[name].type);
      }
    }
    assert.equal(sfxOf('whoosh').label, 'Whoosh');
    assert.equal(sfxOf('nothing'), undefined);
  });

  it('writes a song the engine takes as it is: valid, complete, the same every time', () => {
    for (const { id } of SFX) {
      const song = sfxSong(id);
      assert.deepEqual(validateSong(song).problems, [], id);
      assert.deepEqual(normalizeSong(song), song, id);
      assert.deepEqual(sfxSong(id), song, id);
      assert.equal(song.bars, 1, id);
      assert.ok(
        song.parts.every((part) => part.name),
        `${id}: every part is named`,
      );
    }
  });

  it('never throws: an unknown effect is null, unusable settings are the defaults', () => {
    assert.equal(sfxSong('laser'), null);
    assert.equal(sfxSong(undefined), null);
    assert.equal(sfxMoment('laser'), 0);
    const hostile = { length: 'long', pitch: {}, brightness: NaN, key: 7, scale: 'loud' };
    for (const { id } of SFX) {
      assert.deepEqual(sfxSong(id, hostile), sfxSong(id), id);
      assert.deepEqual(sfxSong(id, null), sfxSong(id), id);
      const far = sfxSong(id, { length: 1e9, pitch: -1e9, brightness: 99 });
      assert.deepEqual(validateSong(far).problems, [], id);
      assert.ok(songSeconds(far) <= 12, `${id}: ${songSeconds(far)} s at the longest`);
    }
  });
});

describe('every sound effect, rendered', () => {
  for (const effect of SFX) {
    it(`${effect.id}: sounds, does not clip, starts and ends without a click`, () => {
      const shape = shapes.get(effect.id);
      assert.ok(shape.mono.every(Number.isFinite), 'every sample is a number');
      assert.ok(shape.peak > 0.2, `it is heard: peak ${db(shape.peak).toFixed(1)} dBFS`);
      // Three decibels under the limiter's ceiling: the limiter has nothing to do.
      assert.ok(shape.peak < 0.71, `peak ${db(shape.peak).toFixed(1)} dBFS`);
      assert.ok(Math.abs(shape.mean) < 1e-3, `no offset (${shape.mean})`);
      // It starts from nothing: the first samples are no step…
      assert.ok(shape.first < shape.peak * 0.1, `first samples ${shape.first}`);
      // …and it is over before the song is: nothing is cut off at the end.
      assert.ok(shape.tail < shape.peak / 30, `still at ${shape.tail} near its end`);
      assert.ok(shape.over <= shape.seconds - 0.02, `over by ${shape.over} of ${shape.seconds} s`);
    });
  }

  it('is at its point where the catalog says: a hit at once, a whoosh half-way, a riser at its end', () => {
    for (const effect of SFX) {
      const shape = shapes.get(effect.id);
      const { length } = sfxOf(effect.id).settings;
      const near = (seconds) => Math.abs(shape.loudest - effect.moment) <= seconds;
      if (effect.moment === 0)
        assert.ok(
          shape.loudest < 0.5 && shape.begins <= 0.005,
          `${effect.id}: begins at ${shape.begins}`,
        );
      else if (effect.kind === 'move') assert.ok(near(length.default * 0.2), effect.id);
      else {
        // A build-up is loudest just before its moment and falls away right after it.
        assert.ok(
          shape.loudest <= effect.moment && near(length.default * 0.12),
          `${effect.id}: loudest at ${shape.loudest}`,
        );
        const before = Math.max(
          ...shape.mono.subarray((effect.moment - 0.1) * 48000, effect.moment * 48000),
        );
        const after = Math.max(
          ...shape.mono.subarray((effect.moment + 0.12) * 48000, (effect.moment + 0.2) * 48000),
        );
        assert.ok(
          db(before) - db(after) > 12,
          `${effect.id}: ${db(before) - db(after)} dB down after it`,
        );
      }
    }
  });

  it('differs from every other: no two are alike in length, shape, brightness and tone', () => {
    assert.equal(new Set(SFX.map(({ id }) => hash(renderSong(sfxSong(id))))).size, SFX.length);
    let nearest = { apart: Infinity, pair: '' };
    for (const [a, one] of shapes) {
      for (const [b, other] of shapes) {
        if (a >= b) continue;
        const apart = unlike(one, other);
        if (apart < nearest.apart) nearest = { apart, pair: `${a} and ${b}` };
        assert.ok(apart >= 1, `${a} and ${b} are too alike (${apart.toFixed(2)})`);
      }
    }
    console.log(
      `    the two most alike: ${nearest.pair}, ${nearest.apart.toFixed(2)} (1 = clearly different)`,
    );
  });

  it('a whoosh passes from left to right; a small hit stays in the middle', () => {
    const { left, right } = shapes.get('whoosh');
    const loudestAt = (signal) => {
      let best = 0;
      for (let at = 0, top = 0; at + 2400 < signal.length; at += 240) {
        let sum = 0;
        for (let i = 0; i < 2400; i++) sum += signal[at + i] ** 2;
        if (sum > top) [top, best] = [sum, at];
      }
      return best / 48000;
    };
    assert.ok(
      loudestAt(right) - loudestAt(left) > 0.05,
      `${loudestAt(left)} then ${loudestAt(right)}`,
    );
    assert.ok(shapes.get('whoosh').width > 0.5);
    assert.ok(shapes.get('thud').width < 0.01 && shapes.get('tick').width < 0.01);
  });
});

describe('the settings of a sound effect', () => {
  it('length: a longer effect lasts longer, and is still at its point where it says', () => {
    for (const effect of SFX.filter((one) => one.settings.length)) {
      const { min, max } = effect.settings.length;
      const [short, long] = [min, Math.min(max, 5)].map((length) => ({
        length,
        shape: shapeOf(sfxSong(effect.id, { length })),
      }));
      assert.ok(
        long.shape.over > short.shape.over * 1.3,
        `${effect.id}: ${short.shape.over} → ${long.shape.over}`,
      );
      for (const { length, shape } of [short, long]) {
        assert.ok(shape.peak < CEILING + 1e-4 && shape.first < 0.05, `${effect.id} at ${length} s`);
        assert.ok(
          shape.tail < shape.peak / 20,
          `${effect.id} at ${length} s ends at ${shape.tail}`,
        );
        const moment = sfxMoment(effect.id, { length });
        if (moment > 0)
          assert.ok(
            Math.abs(shape.loudest - moment) <= length * 0.25 + 0.03,
            `${effect.id}: ${shape.loudest} for ${moment}`,
          );
      }
    }
    assert.equal(sfxMoment('whoosh', { length: 1 }), 0.5);
    assert.equal(sfxMoment('riser', { length: 3 }), 3);
  });

  it('pitch and brightness: higher is higher, brighter is brighter', () => {
    for (const effect of SFX) {
      // Its strongest tone moves up, or — for noise — the centre of its energy does.
      const [low, high] = [-12, 12].map((pitch) => shapeOf(sfxSong(effect.id, { pitch })));
      const moved = Math.max(high.strongest / low.strongest, high.centroid / low.centroid);
      assert.ok(
        moved > 1.25,
        `${effect.id}: an octave either way moves it ${moved.toFixed(2)} times`,
      );
      if (!effect.settings.brightness) continue;
      const [dark, bright] = [0, 1].map(
        (brightness) => shapeOf(sfxSong(effect.id, { brightness })).centroid,
      );
      assert.ok(
        bright > dark * 1.08,
        `${effect.id}: brightness moves it from ${dark} to ${bright} Hz`,
      );
    }
  });

  it('key: a tuned effect plays the key note — a chime in D rings at D, in tune', () => {
    for (const [key, note] of [
      ['C', 72],
      ['D', 74],
      ['Bb', 82],
    ]) {
      const { mono } = shapeOf(sfxSong('chime', { key }));
      const hertz = partial(spectrum(mono, 0.05, 32768), noteHz(note));
      assert.ok(Math.abs(cents(hertz, noteHz(note))) < 6, `${key}: ${hertz.toFixed(1)} Hz`);
      assert.equal(sfxSong('chime', { key }).key, key);
    }
    const third = (scale) => sfxSong('sting', { scale }).parts[0].notes.map((note) => note[2] % 12);
    assert.ok(third('major').includes(4) && !third('major').includes(3));
    assert.ok(third('minor').includes(3) && !third('minor').includes(4));
    assert.equal(
      sfxSong('whoosh', { key: 'D' }).key,
      'C',
      'an effect without a pitch has no key to set',
    );
  });
});

describe('sound effects and the engine', () => {
  it('gives the same samples every time, and whatever the chunks', () => {
    for (const { id } of SFX) {
      const song = sfxSong(id);
      const whole = renderSong(song);
      const renderer = createRenderer(song);
      const pieces = new Float32Array(renderer.frames * 2);
      for (let at = 0; at < pieces.length; ) {
        const chunk = renderer.render(733);
        pieces.set(chunk, at);
        at += chunk.length;
      }
      assert.equal(hash(pieces), hash(whole), id);
      assert.equal(hash(renderSong(structuredClone(song))), hash(whole), id);
    }
  });

  it('renders every effect many times faster than it plays', () => {
    const lines = [];
    for (const { id } of SFX) {
      const song = sfxSong(id);
      let best = 0;
      for (let run = 0; run < 3; run++) {
        const before = process.cpuUsage();
        const samples = renderSong(song);
        const { user, system } = process.cpuUsage(before);
        best = Math.max(best, samples.length / 2 / 48000 / ((user + system) / 1e6));
      }
      lines.push(`${id} ${best.toFixed(0)}×`);
      assert.ok(best >= 15, `${id}: ${best.toFixed(1)} × real time`);
    }
    console.log(`    ${lines.join(', ')}`);
  });
});
