import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { noteHz } from './math.js';
import { createRenderer, renderSong } from './renderer.js';
import { hash, level, play, solo } from './testkit.js';
import { cents, pitch } from './testkitSpectrum.js';

/** A plain sine, held: nothing but the pitch envelope moves it. */
const PLAIN = {
  ...{ osc1Wave: 'sine', osc1Level: 1, osc2Level: 0, unison: 1, fm: 0, subLevel: 0 },
  ...{ cutoff: 12000, resonance: 0, keyTrack: 0, filterEnv: 0, lfoPitch: 0, lfoAmp: 0, glide: 0 },
  ...{ attack: 0.002, decay: 0.1, sustain: 1, release: 0.05, velocity: 0 },
};
/** One held note of two seconds at 120 BPM. */
const held = (params, notes = [[0, 4, 69, 1]]) =>
  solo('keys', notes, { params: { ...PLAIN, ...params }, song: { bars: 1, tail: 0.5 } });

/**
 * The pitch of a sound around a time, as semitones from A4. The meter looks
 * at 24 periods, so it is started 12 periods of the pitch expected before.
 */
function semitonesAt(mono, seconds, expected = 0) {
  const near = noteHz(69 + expected);
  return cents(pitch(mono, seconds - 12 / near, near), noteHz(69)) / 100;
}

describe('the pitch envelope', () => {
  it('starts a note away from its pitch and brings it there in a straight line', () => {
    const { mono } = play(held({ pitchEnv: -12, pitchTime: 1 }));
    // A quarter, half and three quarters of the way: nine, six and three semitones to go.
    for (const [seconds, wanted] of [
      [0.25, -9],
      [0.5, -6],
      [0.75, -3],
    ]) {
      const found = semitonesAt(mono, seconds, wanted);
      assert.ok(Math.abs(found - wanted) < 0.1, `${found.toFixed(2)} st at ${seconds} s`);
    }
    assert.ok(Math.abs(semitonesAt(mono, 1.2)) < 0.04, 'arrived: in tune');
    assert.ok(Math.abs(semitonesAt(mono, 1.8)) < 0.04, 'and stays there');
  });

  it('falls into the note when it starts above it', () => {
    const { mono } = play(held({ pitchEnv: 7, pitchTime: 0.4 }));
    const early = semitonesAt(mono, 0.1, 5.25);
    assert.ok(Math.abs(early - 5.25) < 0.1, `${early.toFixed(2)} st a quarter of the way down`);
    assert.ok(Math.abs(semitonesAt(mono, 0.6)) < 0.04);
  });

  it('is off at 0: whatever its time says, not one sample changes', () => {
    const plain = hash(renderSong(held({})));
    for (const pitchTime of [0.001, 0.1, 10]) {
      assert.equal(hash(renderSong(held({ pitchEnv: 0, pitchTime }))), plain);
    }
    assert.notEqual(hash(renderSong(held({ pitchEnv: 0.1 }))), plain);
    // …and every preset leaves it off.
    const line = [
      [0, 1, 60, 0.8],
      [0.5, 1, 64, 0.8],
      [1, 1, 67, 0.8],
    ];
    assert.equal(
      hash(renderSong(solo('lead', line, { params: { pitchTime: 3 } }))),
      hash(renderSong(solo('lead', line))),
    );
  });

  it('gives the same samples whatever the chunks', () => {
    const song = held({ pitchEnv: -24, pitchTime: 0.7, lfoPitch: 0.3 });
    const whole = renderSong(song);
    for (const size of [1, 31, 480, 4099]) {
      const renderer = createRenderer(song);
      const pieces = new Float32Array(renderer.frames * 2);
      for (let at = 0; at < pieces.length; ) {
        const chunk = renderer.render(size);
        pieces.set(chunk, at);
        at += chunk.length;
      }
      assert.equal(hash(pieces), hash(whole), `chunks of ${size}`);
    }
  });

  it('begins again with every note that is struck, and not with a note tied on (mono)', () => {
    const mono = { voices: 1, pitchEnv: -12, pitchTime: 0.4 };
    // Two notes apart: each is struck, each slides.
    const apart = play(
      held(mono, [
        [0, 1, 69, 1],
        [2, 1.5, 69, 1],
      ]),
    ).mono;
    const second = semitonesAt(apart, 1.1, -9);
    assert.ok(Math.abs(second + 9) < 0.1, `the second note starts low too: ${second.toFixed(2)}`);
    // The second starts while the first is held: legato — only the note moves.
    const tied = play(
      held(mono, [
        [0, 2.5, 69, 1],
        [2, 1.5, 69, 1],
      ]),
    ).mono;
    assert.ok(Math.abs(semitonesAt(tied, 1.1)) < 0.05, 'a tied note does not slide again');
  });

  it('does not click: a sweep of four octaves has no jump from one sample to the next', () => {
    const sweep = play(held({ pitchEnv: -48, pitchTime: 1.5 }, [[0, 4, 96, 1]]));
    const steady = play(held({}, [[0, 4, 96, 1]]));
    assert.ok(level(sweep.mono).finite);
    // No step is larger than the steepest step of the note it arrives at.
    assert.ok(level(sweep.mono).jump <= level(steady.mono).jump * 1.02);
  });
});
