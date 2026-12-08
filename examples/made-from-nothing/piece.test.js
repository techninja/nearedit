import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clipKind, isMusicClip, validateEdl } from '#utils/edl/index.js';
import { requirements } from '#utils/compose/index.js';
import { barTimes, musicSeconds, validateSong } from '#utils/music/index.js';
import { renderFrame } from '../../src/api/compose/index.js';
import { LOGO_SOUND, logoSong } from '../logo-sting/sound.js';
import { buildPiece } from './piece.js';
import { SCORE, writeScore } from './score.js';
import { cuesOf } from './sound.js';

const saved = JSON.parse(
  readFileSync(new URL('./made-from-nothing.json', import.meta.url), 'utf8'),
);

/** Share of pixels that are not near-black, sampled. */
function lit(canvas) {
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let count = 0;
  for (let i = 0; i < data.length; i += 16) if (data[i] + data[i + 1] + data[i + 2] > 60) count++;
  return count / (data.length / 16);
}

describe('example: made from nothing', () => {
  const doc = buildPiece();
  const all = doc.tracks.flatMap((track) => track.clips);
  /** The picture: what the video tracks hold. Its sound is looked at below. */
  const clips = doc.tracks.filter((track) => track.type === 'video').flatMap((t) => t.clips);

  it('builds a valid document, the same every time', () => {
    assert.deepEqual(validateEdl(doc).problems, []);
    assert.deepEqual(buildPiece(), doc);
  });

  it('is the document saved beside it (run build.js after changing a scene)', () => {
    assert.deepEqual(JSON.parse(JSON.stringify(doc)), saved);
  });

  it('uses no media at all: only generators, text and songs', () => {
    assert.equal(clips.length, 25);
    assert.ok(all.every((clip) => !clip.sourceFile));
    assert.deepEqual([...new Set(clips.map(clipKind))].sort(), ['generator', 'title']);
    assert.deepEqual(requirements(doc).images, []);
    const heard = all.filter((clip) => !clips.includes(clip));
    assert.equal(heard.length, 11);
    assert.ok(heard.every((clip) => isMusicClip(clip) && clip.placeholder));
    for (const clip of heard) assert.deepEqual(validateSong(clip.music.song).problems, []);
  });

  it('runs 25 seconds with keyframes and effects in every scene', () => {
    assert.equal(Math.max(...clips.map((clip) => clip.timelineEnd)), 25);
    assert.equal(Math.max(...all.map((clip) => clip.timelineEnd)), 25, 'sound adds no time');
    for (const from of [0, 5, 10, 15, 20]) {
      const scene = clips.filter((c) => c.timelineStart >= from && c.timelineStart < from + 5);
      assert.ok(scene.length >= 4, `scene at ${from} s has ${scene.length} layers`);
      assert.ok(
        scene.some((clip) => Object.keys(clip.keyframes).length),
        `scene at ${from} s has no keyframes`,
      );
      assert.ok(
        scene.some((clip) => clip.effects.length),
        `scene at ${from} s has no effects`,
      );
    }
  });

  it('draws: every scene puts a picture on the frame', async () => {
    for (const time of [2.5, 7.5, 12.5, 17.5, 22.5]) {
      const canvas = await renderFrame(doc, time, { width: 320, height: 180 });
      assert.ok(lit(canvas) > 0.2, `frame at ${time} s is mostly black`);
    }
  });

  describe('its sound', () => {
    const track = (/** @type {string} */ name) => doc.tracks.find((one) => one.name === name);
    const frames = (/** @type {any[]} */ list) => list.map((c) => Math.round(c.timelineStart * 30));
    const cues = cuesOf(doc);
    const of = (/** @type {string} */ what) => cues.filter((cue) => cue.what === what);

    it('finds its cues in the picture: four wipes, five titles', () => {
      assert.deepEqual(
        of('transition').map((cue) => [cue.frame, cue.frames, cue.style]),
        [
          [150, 18, 'radial'],
          [300, 18, 'radial'],
          [450, 18, 'wipe'],
          [600, 18, 'clock'],
        ],
      );
      assert.deepEqual(
        of('title').map((cue) => [cue.frame, cue.style, cue.scene]),
        [
          [12, 'slide-up', 0],
          [168, 'slide-down', 1],
          [318, 'scale', 2],
          [465, 'blur', 3],
          [621, 'scale', 4],
        ],
      );
      assert.deepEqual(
        doc.markers.map((marker) => [marker.time, marker.label]),
        [
          [5, 'Shapes'],
          [10, 'Particles'],
          [15, 'Effects'],
          [20, 'End card'],
        ],
      );
    });

    it('has a score that changes with the scenes and ends on its chord as the end card arrives', () => {
      const [score] = track('Music').clips;
      const { song, sections } = writeScore(doc.markers);
      assert.deepEqual(validateSong(song).problems, []);
      assert.deepEqual([score.music.song.bpm, score.music.song.bars], [96, 9]);
      assert.deepEqual([score.music.song.key, score.music.song.scale], [SCORE.key, 'minor']);
      // A section begins on every scene change; the last bar — the final chord — at 20 s.
      const lines = barTimes(score.music.song);
      assert.deepEqual(
        sections.map((section) => [section.name, lines[section.from]]),
        [
          ['intro', 0],
          ['verse', 5],
          ['lift', 10],
          ['outro', 15],
        ],
      );
      assert.deepEqual([lines.at(-2), musicSeconds(score.music.song)], [20, 22.5]);
      assert.deepEqual(
        [score.timelineStart, score.timelineEnd, score.volume, score.fadeIn, score.fadeOut],
        [0, 25, 0.7, 0.4, 2.5],
      );
    });

    it('has a whoosh on every wipe, an accent on every title and a riser into the end card', () => {
      const effects = track('Sound effects').clips;
      const whooshes = effects.filter((clip) => clip.label === 'Whoosh');
      assert.deepEqual(frames(whooshes), [150, 300, 450, 600], 'on the wipe’s first frame');
      const [riser] = effects.filter((clip) => clip.label === 'Riser');
      assert.deepEqual([riser.timelineEnd, riser.fadeOut], [20, 1 / 30]);
      const accents = track('Sound accents').clips;
      assert.deepEqual(frames(accents.slice(0, 4)), [12, 168, 318, 465], 'as the title arrives');
      assert.deepEqual(
        accents.map((clip) => clip.label),
        ['Slide', 'Slide', 'Pop', 'Chime', 'Audio logo'],
      );
      for (const clips of [effects, accents]) {
        clips.forEach((clip, i) => {
          assert.ok(clip.volume <= SCORE.volume && clip.intent === 'sfx', clip.label);
          if (i) assert.ok(clip.timelineStart >= clips[i - 1].timelineEnd, 'none overlaps');
        });
      }
    });

    it('ends on NearEdit’s audio logo: its first note on the frame the name arrives', () => {
      const logo = track('Sound accents').clips.at(-1);
      assert.deepEqual(logo.music.song, track('Sound accents').clips.at(-1).music.song);
      assert.deepEqual(validateSong(logoSong()).problems, []);
      const first = Math.round(logo.timelineStart * 30) + LOGO_SOUND.clips[0] - LOGO_SOUND.from;
      assert.equal(first, of('title').at(-1).frame);
      assert.equal(logo.music.song.parts.find((part) => part.name === 'Clips').notes.length, 3);
    });
  });
});
