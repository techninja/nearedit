import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardFor, madeFor } from '#utils/generate/testkit.js';
import {
  attachTake,
  createEdl,
  estimateSpeech,
  generateState,
  insertGenerated,
  insertSpeech,
  newClipIds,
  splitClips,
  trimClipEnd,
  updateGenerate,
} from './index.js';
import { assertValid, clipOf, deepFreeze } from './testkit.js';

/**
 * A clip lasts whole frames, a take does not: at 30 frames a second a clip
 * that shows all of a take 1.863 s long stops at 1.833 s. Whether a clip
 * shows "the whole" of its take — and so follows the length of the next
 * one — must not depend on which side of half a frame that remainder falls.
 */
const SAID = { kind: 'speech', text: 'Every edit starts with a cut.', voice: 'af_heart' };
const FOX = { kind: 'video', prompt: 'a fox running through fresh snow', seed: 5 };
const VOICE = { backend: 'kokoro', revision: 'k1' };
const sound = { width: 0, height: 0 };
const frames = (/** @type {number} */ seconds) => Math.round(seconds * 30);
const span = (/** @type {any} */ clip) => [
  frames(clip.timelineStart),
  frames(clip.timelineEnd),
  frames(clip.sourceIn),
  frames(clip.sourceOut),
];
/** A stand-in of a length, and results of lengths, for a description. */
const silence = (/** @type {any} */ spec, /** @type {number} */ duration) =>
  cardFor(spec, { file: '/p/.nearedit/generate/silence.wav', duration, ...sound });
const spoken = (/** @type {any} */ spec, /** @type {number} */ duration) =>
  madeFor(spec, { duration, ...sound, backend: 'kokoro', basis: VOICE });
/** One clip at second 5 with a stand-in of a length. */
function standing(/** @type {any} */ spec, /** @type {number} */ duration) {
  const before = createEdl({ fps: 30 });
  const take = spec.kind === 'speech' ? silence(spec, duration) : cardFor(spec, { duration });
  const edl = insertGenerated(before, spec, { time: 5, duration, take });
  return { edl: deepFreeze(edl), id: newClipIds(before, edl)[0] };
}

describe('the length of a generated clip follows its take', () => {
  // 1.863 s is 55.89 frames (just under a whole one more), 3.047 s is 91.41 (just over).
  for (const [guess, shown] of [
    [1.863, 55],
    [3.047, 91],
    [2.0, 60],
    [1.85, 55],
  ]) {
    it(`narration that stood in for ${guess} s grows and shrinks with what was said`, () => {
      const { edl, id } = standing(SAID, guess);
      assert.deepEqual(span(clipOf(edl, id)), [150, 150 + shown, 0, shown]);
      const longer = assertValid(attachTake(edl, spoken(SAID, 4)));
      assert.deepEqual(span(clipOf(longer, id)), [150, 270, 0, 120], 'a longer take: all of it');
      assert.equal(generateState(clipOf(longer, id)), 'ready');
      const shorter = assertValid(attachTake(edl, spoken(SAID, 1.21)));
      assert.deepEqual(span(clipOf(shorter, id)), [150, 186, 0, 36], 'a shorter one: all of it');
    });
  }

  it('goes on following from one take to the next, whatever their remainders', () => {
    const start = standing(SAID, 1.863);
    const { id } = start;
    let { edl } = start;
    // 2.0625 s is 61.875 frames, 3.508 s is 105.24, 4.99 s is 149.7.
    for (const [seconds, shown] of [
      [2.0625, 61],
      [3.508, 105],
      [4.99, 149],
      [1.0625, 31],
    ]) {
      const text = `${SAID.text} Take ${seconds}.`;
      edl = updateGenerate(edl, id, { text });
      edl = assertValid(attachTake(edl, spoken({ ...SAID, text }, seconds)));
      assert.deepEqual(span(clipOf(edl, id)), [150, 150 + shown, 0, shown], `${seconds} s`);
    }
  });

  it('holds for a video take as well: 2.0625 s shown as 61 frames, then a longer one', () => {
    const before = createEdl({ fps: 30 });
    const placed = insertGenerated(before, FOX, { time: 5, duration: 6 });
    const [id] = newClipIds(before, placed);
    const first = assertValid(attachTake(placed, madeFor(FOX, { duration: 2.0625 })));
    assert.deepEqual(span(clipOf(first, id)), [150, 211, 0, 61], 'cut to what was made');
    const again = updateGenerate(first, id, { seed: 6 });
    const longer = assertValid(attachTake(again, madeFor({ ...FOX, seed: 6 }, { duration: 4.07 })));
    assert.deepEqual(span(clipOf(longer, id)), [150, 272, 0, 122], 'the whole of the longer take');
    const shorter = assertValid(attachTake(again, madeFor({ ...FOX, seed: 6 }, { duration: 1.5 })));
    assert.deepEqual(span(clipOf(shorter, id)), [150, 195, 0, 45]);
  });

  it('leaves a clip somebody trimmed on purpose as it was trimmed', () => {
    for (const guess of [1.863, 3.047]) {
      const { edl, id } = standing(SAID, guess);
      const end = clipOf(edl, id).timelineEnd;
      // One frame off the end is a trim; half a frame of remainder is not.
      const trimmed = deepFreeze(trimClipEnd(edl, id, end - 1 / 30));
      const kept = frames(end - 1 / 30) - 150;
      assert.deepEqual(span(clipOf(trimmed, id)), [150, 150 + kept, 0, kept]);
      const longer = assertValid(attachTake(trimmed, spoken(SAID, 4)));
      assert.deepEqual(span(clipOf(longer, id)), [150, 150 + kept, 0, kept], 'its trim stays');
      const shorter = assertValid(attachTake(trimmed, spoken(SAID, 1)));
      assert.deepEqual(span(clipOf(shorter, id)), [150, 180, 0, 30], 'cut to what there is');
    }
  });

  it('keeps both windows of a clip that was cut in two while it stood in', () => {
    const { edl } = standing(SAID, 3.047);
    const cut = deepFreeze(splitClips(edl, 6));
    const pieces = cut.tracks.flatMap((track) => track.clips).map(span);
    assert.deepEqual(pieces, [
      [150, 180, 0, 30],
      [180, 241, 30, 91],
    ]);
    const said = assertValid(attachTake(cut, spoken(SAID, 4)));
    assert.deepEqual(said.tracks.flatMap((track) => track.clips).map(span), pieces);
  });

  it('gives narration nothing was made for yet the length of its first take', () => {
    const before = createEdl({ fps: 30 });
    const placed = insertSpeech(before, SAID.text, { voice: 'af_heart', time: 5 });
    const [id] = newClipIds(before, placed);
    assert.equal(clipOf(placed, id).placeholder, true);
    // As long as a guess; what was said is the truth, longer or shorter.
    const guess = Math.round(estimateSpeech(SAID.text) * 30);
    assert.deepEqual(span(clipOf(placed, id)), [150, 150 + guess, 0, guess]);
    const said = assertValid(attachTake(placed, { ...spoken(SAID, 4), clipId: id }));
    assert.deepEqual(span(clipOf(said, id)), [150, 270, 0, 120]);
    const brief = assertValid(attachTake(placed, { ...spoken(SAID, 1.21), clipId: id }));
    assert.deepEqual(span(clipOf(brief, id)), [150, 186, 0, 36]);
    // A video is a wish: a placeholder of 2 s shows the first 2 s of a longer take.
    const wished = insertGenerated(before, FOX, { time: 5, duration: 2 });
    const [fox] = newClipIds(before, wished);
    const made = attachTake(wished, { ...madeFor(FOX, { duration: 4 }), clipId: fox });
    assert.deepEqual(span(clipOf(made, fox)), [150, 210, 0, 60]);
  });
});
