import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builtinKit, coverTime, resolveKit } from '#utils/brand/index.js';
import {
  createClip,
  createEdl,
  createTrack,
  deleteClips,
  insertMusicClip,
  moveClips,
  timelineDuration,
  toggleTrackLock,
  trimClipEnd,
  updateClip,
  updateMarker,
  validateEdl,
} from '#utils/edl/index.js';
import { isStaleMusic } from '#utils/music/clip.js';
import { SFX_INTENT, sfxMoment, sfxSong } from '#utils/music/sfx/index.js';
import { musicSeconds, songSeconds } from '#utils/music/timing.js';
import { MARKS, TRACKS, marked } from './marks.js';
import { brandPass } from './pass.js';
import { SOUND_LEVELS, markedSound } from './passSound.js';
import { PARTS, readBrandRequest } from './request.js';
import { kitSound } from './sound.js';

const clean = resolveKit(builtinKit('clean'));
const bold = resolveKit(builtinKit('bold'));
const ALL = { intro: true, outro: true, bug: true, names: true, stingers: true, chapters: true };
/** A plan with every part on — sound too — and whatever a test says. */
const plan = (parts = {}) => ({
  parts: { ...ALL, sound: true, captions: true, restyle: true, ...parts },
  ...{ title: 'Park day', subtitle: '', closing: null, speakers: [], chapters: [], items: [] },
});
const shot = (file, start, end) =>
  createClip({ sourceFile: file, sourceOut: end - start, timelineStart: start, timelineEnd: end });
/** Three shots cut at 6 and 12, their sound, and named markers on both cuts. */
function timeline() {
  const video = [shot('/m/a.mp4', 0, 6), shot('/m/b.mp4', 6, 12), shot('/m/c.mp4', 12, 18)];
  return createEdl({
    tracks: [
      createTrack('video', { trackId: 'v1', name: 'Video 1', clips: video }),
      createTrack('audio', { trackId: 'a1', name: 'Audio 1', clips: [shot('/m/a.wav', 0, 18)] }),
    ],
    markers: [
      { markerId: 'm1', time: 6, label: 'The river', color: '' },
      { markerId: 'm2', time: 12, label: 'Home', color: '' },
    ],
  });
}
const of = (edl, mark) => markedSound(edl, mark).map(({ clip }) => clip);
const said = (out) => out.done.map((entry) => `${entry.state} ${entry.what}`);
const heard = (out) => said(out).filter((line) => /Sting under|Whoosh/.test(line));
/** A document without the pass's sound track, and without the ids that differ from run to run. */
const withoutSound = (edl) =>
  JSON.parse(
    JSON.stringify(
      { ...edl, tracks: edl.tracks.filter((track) => track.name !== TRACKS.sound) },
      (key, value) => (key === 'clipId' || key === 'trackId' ? undefined : value),
    ),
  );

test('a sting under the intro and a whoosh under each stinger, on a track of their own', () => {
  const out = brandPass(timeline(), bold, plan());
  assert.deepEqual(validateEdl(out.edl).problems, []);
  assert.deepEqual(heard(out), [
    'placed Sting under the intro',
    'placed Whoosh under the stinger',
    'placed Whoosh under the stinger',
  ]);
  const track = out.edl.tracks.find((one) => one.name === TRACKS.sound);
  assert.deepEqual([track.type, track.clips.length], ['audio', 3]);
  const audio = out.edl.tracks.filter((one) => one.type === 'audio');
  assert.deepEqual([audio[0], audio[1].trackId], [track, 'a1'], 'the first of the audio tracks');
  assert.ok(
    track.clips.every((clip) => clip.placeholder && isStaleMusic(clip) && !clip.sourceFile),
  );

  // The sting: where the intro starts, in the kit's key, over before the intro is.
  const [intro] = marked(out.edl, MARKS.intro);
  const [sting] = of(out.edl, MARKS.sting);
  assert.deepEqual(kitSound(bold), { key: 'E', scale: 'minor' });
  assert.deepEqual(sting.music.song, sfxSong('sting', { key: 'E', scale: 'minor' }));
  assert.deepEqual([sting.label, sting.volume], ['Sting', SOUND_LEVELS.sting]);
  assert.equal(sting.timelineStart, intro.clip.timelineStart);
  assert.ok(sting.timelineEnd <= intro.clip.timelineEnd, 'it does not ring into the piece');
  assert.ok(sting.timelineEnd - sting.timelineStart >= songSeconds(sting.music.song) - 1 / 30);

  // A whoosh: it starts with its stinger and is loudest where the stinger covers the cut.
  const stingers = marked(out.edl, MARKS.stinger).map(({ clip }) => clip);
  const whooshes = of(out.edl, MARKS.whoosh);
  assert.equal(stingers.length, 2);
  whooshes.forEach((whoosh, i) => {
    const stinger = stingers[i];
    assert.equal(whoosh.timelineStart, stinger.timelineStart, 'to the frame');
    const length = musicSeconds(whoosh.music.song);
    const cover = coverTime(stinger.element.design, stinger.timelineEnd - stinger.timelineStart);
    const moment = whoosh.timelineStart + sfxMoment('whoosh', { length });
    assert.ok(Math.abs(moment - (stinger.timelineStart + cover)) < 1e-3, 'loudest on the cut');
    assert.deepEqual([whoosh.label, whoosh.volume], ['Whoosh', SOUND_LEVELS.whoosh]);
  });
  // The cuts lie at 6 and 12 of the timeline that came in; the intro moved them later.
  const cuts = whooshes.map((whoosh) => whoosh.timelineStart + musicSeconds(whoosh.music.song) / 2);
  assert.deepEqual(
    cuts.map((time) => Math.round(time * 100) / 100),
    [6 + out.opened.by, 12 + out.opened.by],
  );
});

test('a second pass doubles nothing: it returns the very document', () => {
  const first = brandPass(timeline(), clean, plan());
  const second = brandPass(first.edl, clean, plan());
  assert.equal(second.edl, first.edl, 'not a clip more, not a change');
  assert.deepEqual(heard(second), [
    'kept Sting under the intro',
    'kept Whoosh under the stinger',
    'kept Whoosh under the stinger',
  ]);
  const third = brandPass(second.edl, clean, plan());
  assert.deepEqual([of(third.edl, MARKS.sting).length, of(third.edl, MARKS.whoosh).length], [1, 2]);
});

test('switched off, the pass is what it was — and what an earlier pass placed stays', () => {
  const input = timeline();
  const quiet = brandPass(input, clean, plan({ sound: false }));
  assert.equal(
    quiet.edl.tracks.some((track) => track.name === TRACKS.sound),
    false,
  );
  assert.deepEqual(heard(quiet), []);
  const loud = brandPass(input, clean, plan());
  assert.deepEqual(withoutSound(loud.edl), withoutSound(quiet.edl), 'sound changes no picture');
  assert.equal(timelineDuration(loud.edl), timelineDuration(quiet.edl), 'and adds no time');
  // Off after an earlier pass: its sounds are not touched, not even counted.
  const later = brandPass(loud.edl, clean, plan({ sound: false }));
  assert.equal(later.edl, loud.edl);
  assert.deepEqual(heard(later), []);
});

test('a stinger that is gone takes its whoosh with it; a new one gets one', () => {
  const first = brandPass(timeline(), clean, plan());
  const [, home] = first.edl.markers;
  const unnamed = updateMarker(first.edl, home.markerId, { label: '' });
  const second = brandPass(unnamed, clean, plan());
  assert.deepEqual(heard(second), [
    'kept Sting under the intro',
    'kept Whoosh under the stinger',
    'removed Whoosh',
  ]);
  assert.equal(of(second.edl, MARKS.whoosh).length, 1);
  const third = brandPass(
    updateMarker(second.edl, home.markerId, { label: 'Home' }),
    clean,
    plan(),
  );
  assert.deepEqual(heard(third).at(-1), 'placed Whoosh under the stinger');
  assert.equal(of(third.edl, MARKS.whoosh).length, 2);
});

test('the editor’s hand is respected: a sting that was moved or trimmed stays as it is', () => {
  const first = brandPass(timeline(), clean, plan());
  const [sting] = of(first.edl, MARKS.sting);
  const trimmed = trimClipEnd(first.edl, sting.clipId, sting.timelineStart + 1.5);
  const moved = moveClips(trimmed, [sting.clipId], { delta: 0.5 });
  const [mine] = of(moved, MARKS.sting);
  assert.deepEqual([mine.timelineStart, mine.timelineEnd], [0.5, 2]);
  const again = brandPass(moved, clean, plan());
  assert.equal(again.edl, moved);
  // Deleted, it comes back with the next pass — like every part that is on.
  const without = deleteClips(first.edl, [sting.clipId]);
  assert.deepEqual(heard(brandPass(without, clean, plan()))[0], 'placed Sting under the intro');
});

test('a kit that changes its key is followed: the sting is rewritten where it stands', () => {
  const first = brandPass(timeline(), clean, plan({ restyle: false }));
  assert.deepEqual(kitSound(clean), { key: 'C', scale: 'major' });
  const [before] = of(first.edl, MARKS.sting);
  const second = brandPass(first.edl, bold, plan({ restyle: false }));
  assert.ok(heard(second).includes('updated Sting under the intro'));
  const [after] = of(second.edl, MARKS.sting);
  assert.deepEqual([after.music.song.key, after.music.song.scale], ['E', 'minor']);
  assert.deepEqual(
    [after.clipId, after.timelineStart, after.volume],
    [before.clipId, before.timelineStart, before.volume],
  );
  assert.deepEqual(validateEdl(second.edl).problems, []);
});

test('a locked sound track is left alone: nothing is added beside it, nothing changed', () => {
  const first = brandPass(timeline(), clean, plan());
  const track = first.edl.tracks.find((one) => one.name === TRACKS.sound);
  const locked = toggleTrackLock(first.edl, track.trackId);
  const again = brandPass(locked, bold, plan({ restyle: false }));
  assert.deepEqual(
    of(again.edl, MARKS.sting).map((clip) => clip.music.song.key),
    ['C'],
  );
  assert.equal(of(again.edl, MARKS.whoosh).length, 2);
  assert.equal(again.edl.tracks.filter((one) => one.type === 'audio').length, 2);
});

test('a stinger on the cut out of the intro: the sting gives way to its whoosh', () => {
  const doc = timeline();
  const start = { ...doc, markers: [{ markerId: 'm0', time: 0, label: 'Start', color: '' }] };
  const out = brandPass(start, clean, plan());
  assert.deepEqual(validateEdl(out.edl).problems, []);
  const [stinger] = marked(out.edl, MARKS.stinger).map(({ clip }) => clip);
  const [sting] = of(out.edl, MARKS.sting);
  const [whoosh] = of(out.edl, MARKS.whoosh);
  assert.ok(stinger.timelineStart < out.opened.by, 'the stinger starts inside the intro');
  assert.equal(whoosh.timelineStart, stinger.timelineStart);
  assert.equal(sting.timelineEnd, whoosh.timelineStart, 'the sting ends where the whoosh begins');
  assert.ok(sting.fadeOut > 0 && sting.fadeOut <= 0.2, 'let go, not chopped');
  const again = brandPass(out.edl, clean, plan());
  assert.equal(again.edl, out.edl, 'and a second pass leaves it so');
});

test('a cut that already has a sound effect gets no second whoosh', () => {
  // A motion piece's own whoosh lies over the cut at 6 s (10 s once the intro is in).
  const doc = insertMusicClip(timeline(), sfxSong('whoosh'), { time: 5.7 });
  const [id] = doc.tracks.flatMap((track) => track.clips).filter((clip) => clip.music);
  const out = brandPass(updateClip(doc, id.clipId, { intent: SFX_INTENT }), clean, plan());
  assert.equal(marked(out.edl, MARKS.stinger).length, 2);
  assert.deepEqual(
    of(out.edl, MARKS.whoosh).map((clip) => clip.timelineStart),
    [marked(out.edl, MARKS.stinger)[1].clip.timelineStart],
    'only the stinger on the other cut',
  );
  assert.match(out.notes.join(' '), /1 stinger covers a cut that has a sound effect already/);
  assert.equal(brandPass(out.edl, clean, plan()).edl, out.edl);
});

test('no intro, no sting; no picture, no sound at all', () => {
  const bare = brandPass(timeline(), clean, plan({ intro: false, stingers: false }));
  assert.deepEqual(heard(bare), []);
  assert.equal(
    bare.edl.tracks.some((track) => track.name === TRACKS.sound),
    false,
  );
  const empty = createEdl({ tracks: [createTrack('video'), createTrack('audio')] });
  const out = brandPass(empty, clean, plan());
  assert.deepEqual([out.empty, heard(out)], [true, []]);
});

test('the request: sound is a part like the others, and plain words switch it off', () => {
  assert.ok(PARTS.includes('sound'));
  assert.equal(readBrandRequest({}, '', clean).parts.sound, true);
  assert.equal(readBrandRequest({ sound: false }, '', clean).parts.sound, false);
  for (const words of ['no sound', 'without the sting', 'skip sound effects', 'no whooshes']) {
    const request = readBrandRequest({}, words, clean);
    assert.equal(request.parts.sound, false, words);
    assert.deepEqual(request.notes, [], words);
    assert.equal(request.parts.intro, true, 'and nothing else');
  }
});
