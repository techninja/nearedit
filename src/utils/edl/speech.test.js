import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cardFor } from '#utils/generate/testkit.js';
import {
  estimateSpeech,
  generateNeeds,
  generateState,
  insertSpeech,
  isSpeechClip,
  newClipIds,
  toggleTrackLock,
} from './index.js';
import { PARAGRAPHS, SCRIPT, narrated, spans, timeline } from './speechFixture.js';
import { assertValid, clipOf, deepFreeze, testClip, testEdl } from './testkit.js';

describe('insertSpeech', () => {
  it('lays a script out as one clip a paragraph, end to end on a free audio track', () => {
    const { edl, ids } = narrated();
    assertValid(edl);
    assert.equal(ids.length, 3);
    const clips = ids.map((id) => clipOf(edl, id));
    assert.deepEqual(
      clips.map((clip) => clip.generate.text),
      PARAGRAPHS,
    );
    assert.ok(
      clips.every((clip) => isSpeechClip(clip) && clip.placeholder && clip.sourceFile === ''),
    );
    assert.deepEqual(clips[1].generate, {
      ...{ kind: 'speech', text: PARAGRAPHS[1], voice: 'af_heart', speed: 1, engine: '' },
      ...{ key: '', takes: [], take: 0 },
    });
    assert.equal(clips[1].label, 'A timeline is a promise about time: each');
    // On the first audio track with nothing on it — not over the footage's sound.
    const track = edl.tracks.find((one) => one.clips.includes(clips[0]));
    assert.deepEqual([track.trackId, track.type, track.clips.length], ['a2', 'audio', 3]);
    // Each as long as its text takes at a reading speed, on the frame grid, touching.
    assert.equal(clips[0].timelineStart, 0);
    for (const [i, clip] of clips.entries()) {
      const guess = estimateSpeech(PARAGRAPHS[i]);
      assert.ok(Math.abs(clip.timelineEnd - clip.timelineStart - guess) <= 1 / 30);
      if (i) assert.equal(clip.timelineStart, clips[i - 1].timelineEnd);
    }
    assert.deepEqual(
      generateNeeds(edl).map((need) => [need.clipId, need.state, need.card, need.generate.kind]),
      ids.map((id) => [id, 'standin', true, 'speech']),
    );
  });

  it('starts where it is told, on the track it is told — or after what that track holds', () => {
    const at = narrated({ time: 4.01, trackId: 'a3' });
    assert.deepEqual(
      [at.edl.tracks.find((one) => one.trackId === 'a3').clips.length, spans(at.edl, at.ids)[0][0]],
      [3, 120],
    );
    const after = narrated({ trackId: 'a1' });
    assert.equal(spans(after.edl, after.ids)[0][0], 600, 'after the sound that is there');
    assert.equal(clipOf(after.edl, 'sound').timelineEnd, 20);
  });

  it('makes a track called Narration when every audio track is taken or locked', () => {
    const full = deepFreeze(
      toggleTrackLock(
        testEdl({ v1: [], a1: [testClip('sound', 0, 20)], a2: [testClip('music', 5, 30)], a3: [] }),
        'a3',
      ),
    );
    const { edl, ids } = narrated({ time: 2 }, full);
    const track = edl.tracks.find((one) => one.clips.some((clip) => clip.clipId === ids[0]));
    assert.deepEqual([track.name, track.type, edl.tracks.length], ['Narration', 'audio', 5]);
    assert.equal(spans(edl, ids)[0][0], 60);
    // A track is free from a time on when nothing on it is still to come.
    const later = narrated({ time: 30 }, full);
    assert.equal(later.edl.tracks.length, 4, 'after the music, its track is free');
  });

  it('takes its speed, its engine, a pause between paragraphs, and stand-ins made beforehand', () => {
    const before = timeline();
    const cards = PARAGRAPHS.map((text, i) =>
      cardFor(
        { kind: 'speech', text, voice: 'bm_george', speed: 1.5, engine: 'kokoro' },
        { file: `/p/.nearedit/generate/s${i}.wav`, duration: 2 + i, width: 0, height: 0 },
      ),
    );
    const opts = { voice: 'bm_george', speed: 1.5, engine: 'kokoro', gap: 0.5, takes: cards };
    const edl = assertValid(insertSpeech(before, SCRIPT, opts));
    const ids = newClipIds(before, edl);
    assert.deepEqual(spans(edl, ids), [
      [0, 60],
      [75, 165],
      [180, 300],
    ]);
    const clips = ids.map((id) => clipOf(edl, id));
    assert.ok(clips.every((clip) => !clip.placeholder && generateState(clip) === 'standin'));
    assert.deepEqual(
      clips.map((clip) => [clip.generate.speed, clip.generate.engine, clip.sourceFile]),
      cards.map((card) => [1.5, 'kokoro', card.file]),
    );
    assert.equal(clips[0].credit, undefined, 'a stand-in owes no credit');
    // A pause is never so long that the paragraphs stop being a run.
    const wide = insertSpeech(before, SCRIPT, { gap: 30 });
    const [first, second] = newClipIds(before, wide).map((id) => clipOf(wide, id));
    assert.equal(Math.round((second.timelineStart - first.timelineEnd) * 30), 30);
  });

  it('opens room on every track when asked to ripple; says nothing for an empty script', () => {
    const before = deepFreeze(
      testEdl({ v1: [testClip('film', 0, 20), testClip('late', 22, 24)], a1: [], a2: [] }),
    );
    const edl = assertValid(insertSpeech(before, 'One paragraph only.', { time: 5, ripple: true }));
    const [id] = newClipIds(before, edl).filter((one) => isSpeechClip(clipOf(edl, one)));
    const length = clipOf(edl, id).timelineEnd - 5;
    assert.ok(length > 1 && Math.abs(clipOf(edl, 'late').timelineStart - 22 - length) < 1e-6);
    assert.equal(
      clipOf(edl, 'film').timelineEnd,
      5,
      'the film is parted where the narration begins',
    );
    assert.equal(insertSpeech(before, ' \n\n — \n'), before);
    assert.equal(insertSpeech(before, /** @type {any} */ (undefined)), before);
  });
});
