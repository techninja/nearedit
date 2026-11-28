import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { builtinKit, resolveKit } from '#utils/brand/index.js';
import { brandTheme } from '#utils/director/brand/theme.js';
import { getTheme, themeIds } from '#utils/director/motion/themes.js';
import { timelineDuration } from '#utils/edl/query.js';
import { isMusicClip, isStaleMusic } from '#utils/music/clip.js';
import { normalizeSong } from '#utils/music/normalize.js';
import { SFX_INTENT, sfxOf } from '#utils/music/sfx/index.js';
import { songSeconds } from '#utils/music/timing.js';
import { validateSong } from '#utils/music/validate.js';
import { directorRouter } from '../../director.js';
import { getJob } from '../../lib/jobs.js';
import { createProject } from '../testing/fixtures.js';
import { checkResult } from '../testing/invariants.js';
import { briefScenes } from './brief.js';
import { ROWS } from './build.js';
import { completePlan } from './complete.js';
import { SOUND_ROWS } from './sound.js';
import { BRIEF, FORMATS, buildPiece, mergePiece, planFor, row, withoutIds } from './testkit.js';

const FPS = 30;
const frame = (/** @type {number} */ seconds) => Math.round(seconds * FPS);
/** Whether a clip's effect is tuned to a key (a whoosh, a pop, a tick are not). */
const isTuned = (/** @type {any} */ clip) => Boolean(sfxOf(clip.label.toLowerCase()).settings.key);
const sounds = (/** @type {any} */ built) => [
  ...row(built, SOUND_ROWS[0]),
  ...row(built, SOUND_ROWS[1]),
];

test('every theme in every frame has sound: valid music clips, on the grid, inside the piece', () => {
  for (const theme of themeIds()) {
    for (const format of FORMATS) {
      const where = `${theme} ${format.name}`;
      const plan = planFor({ theme, seed: 3 });
      assert.deepEqual(plan.sound, getTheme(theme).sound, 'the theme’s key');
      const { built, result } = buildPiece(plan, { format, seed: 3 });
      assert.deepEqual(checkResult(result, { fps: format.fps }), [], where);
      assert.ok(sounds(built).length >= 6, `${where}: ${sounds(built).length} sounds`);
      for (const name of SOUND_ROWS) {
        const clips = row(built, name);
        clips.forEach((clip, i) => {
          assert.ok(isMusicClip(clip) && isStaleMusic(clip), 'a song, not rendered yet');
          assert.deepEqual(
            [clip.sourceFile, clip.placeholder, clip.intent],
            ['', true, SFX_INTENT],
          );
          assert.deepEqual(validateSong(clip.music.song).problems, []);
          assert.deepEqual(normalizeSong(clip.music.song), clip.music.song);
          if (isTuned(clip)) assert.equal(clip.music.song.key, plan.sound.key);
          const length = clip.timelineEnd - clip.timelineStart;
          assert.ok(
            Math.abs(clip.sourceOut - clip.sourceIn - length) < 1e-9 && clip.sourceIn === 0,
          );
          assert.ok(length <= songSeconds(clip.music.song) + 1e-9, 'never longer than its song');
          for (const edge of [clip.timelineStart, clip.timelineEnd]) {
            assert.ok(Math.abs(edge * format.fps - Math.round(edge * format.fps)) < 1e-6, where);
          }
          assert.ok(clip.timelineEnd <= built.seconds + 1e-9, `${where}: sounds past the end`);
          assert.ok(clip.volume > 0.2 && clip.volume < 0.7, 'quiet enough to sit under a score');
          if (i) assert.ok(clip.timelineStart >= clips[i - 1].timelineEnd - 1e-9, 'no overlap');
        });
      }
      const { edl, problems } = mergePiece(result, format);
      assert.deepEqual(problems, [], where);
      assert.equal(timelineDuration(edl), built.seconds, 'sound adds no time');
      assert.match(built.notes.at(-1), /^Sound: .* in [A-G][b#]? (major|minor) /);
    }
  }
});

test('placed by rule: a whoosh starts with its transition, an accent with its title, to the frame', () => {
  for (const [theme, seed] of [
    ['midnight', 1],
    ['pop', 2],
    ['paper', 5],
    ['neon', 9],
  ]) {
    const { built } = buildPiece(planFor({ theme, seed }), { seed });
    const { shots } = built;
    const starts = (/** @type {string} */ name) =>
      row(built, name).map((clip) => [frame(clip.timelineStart), clip.label]);
    const whooshes = shots.filter((shot) => shot.index > 0 && shot.inF >= 2);
    const last = shots.at(-1);
    const effects = starts(SOUND_ROWS[0]);
    assert.deepEqual(
      effects.filter(([, label]) => label === 'Whoosh').map(([at]) => at),
      whooshes.map((shot) => shot.startF),
      `${theme}: one whoosh per transition, on its first frame`,
    );
    for (const clip of row(built, SOUND_ROWS[0]).filter((one) => one.label === 'Whoosh')) {
      const shot = shots.find((one) => one.startF === frame(clip.timelineStart));
      const { bpm, beatsPerBar } = clip.music.song;
      // The song's one bar is the transition (or half a second, the shortest bar there is).
      assert.ok(Math.abs((60 * beatsPerBar) / bpm - Math.max(0.5, shot.inF / FPS)) < 1e-3);
    }
    assert.deepEqual(
      starts(SOUND_ROWS[1]).map(([at]) => at),
      shots.map((shot) => shot.textF),
      `${theme}: one accent per title, on the frame it starts to arrive`,
    );
    assert.equal(starts(SOUND_ROWS[1]).at(-1)[1], 'Shimmer', 'the closing scene');
    const riser = row(built, SOUND_ROWS[0]).find((clip) => clip.label === 'Riser');
    assert.ok(riser, `${theme}: a riser`);
    assert.equal(frame(riser.timelineEnd), last.startF, 'it stops where the closing scene begins');
    assert.ok(Math.abs(riser.fadeOut - 1 / FPS) < 1e-9, 'cut on its moment: one frame of fade');
    assert.ok(frame(riser.timelineStart) >= shots.at(-2).startF + shots.at(-2).inF);
  }
});

test('switched off, the piece is exactly what it was: six picture rows, not a note more', () => {
  const words = briefScenes(BRIEF).scenes;
  for (const theme of ['midnight', 'pop']) {
    const on = completePlan({ scenes: words }, { seed: 4, theme });
    const off = completePlan({ scenes: words }, { seed: 4, theme, sound: false });
    assert.equal(Object.hasOwn(off.plan, 'sound'), false, 'the plan says nothing of sound');
    const { sound, ...rest } = on.plan;
    assert.deepEqual(rest, off.plan, 'and every other choice is the same');
    assert.deepEqual(sound, getTheme(theme).sound);
    const loud = buildPiece(on.plan, { seed: 4 }).built;
    const quiet = buildPiece(off.plan, { seed: 4 }).built;
    assert.deepEqual(
      quiet.tracks.map((track) => [track.type, track.index, track.name]),
      ROWS.map((name, index) => ['video', index, name]),
    );
    const picture = { tracks: loud.tracks.slice(0, ROWS.length), markers: loud.markers };
    assert.deepEqual(withoutIds(picture), withoutIds(quiet), 'sound changes no picture');
    assert.deepEqual(loud.notes.slice(0, -1), quiet.notes);
    assert.deepEqual([loud.seconds, loud.shots], [quiet.seconds, quiet.shots]);
  }
});

test('the same request gives the same sounds; another seed, another take', () => {
  const make = (/** @type {number} */ seed) =>
    withoutIds(buildPiece(planFor({ theme: 'forest', seed }), { seed }).built);
  assert.deepEqual(make(7), make(7));
  const songs = (/** @type {any} */ piece) =>
    piece.tracks.slice(ROWS.length).flatMap((track) => track.clips.map((clip) => clip.music.song));
  assert.notDeepEqual(songs(make(8)), songs(make(7)));
});

test('a branded piece sounds in the kit’s key, and its opening card gets the sting', () => {
  const kit = resolveKit(builtinKit('bold'));
  const theme = brandTheme(kit);
  assert.deepEqual(theme.sound, { key: 'E', scale: 'minor' });
  const scenes = briefScenes(BRIEF).scenes;
  const { plan } = completePlan({ scenes }, { seed: 1, theme: 'brand' }, theme);
  assert.deepEqual(plan.sound, { key: 'E', scale: 'minor' });
  const { built, result, format } = buildPiece(plan, { seed: 1, theme, kit });
  assert.deepEqual(checkResult(result, { fps: 30 }), []);
  assert.deepEqual(mergePiece(result, format).problems, []);
  const accents = row(built, SOUND_ROWS[1]);
  assert.deepEqual(
    [accents[0].label, accents.at(-1).label, plan.scenes[0].kind, plan.scenes.at(-1).kind],
    ['Sting', 'Shimmer', 'intro', 'outro'],
  );
  const tuned = sounds(built).filter(isTuned);
  assert.ok(tuned.length >= 3 && tuned.every((clip) => clip.music.song.key === 'E'));
  assert.equal(accents[0].music.song.scale, 'minor');
  assert.match(built.notes.at(-1), /in E minor/);
});

// Through the route, as the director panel asks: a project without a single file.
let project;
let server;
let base;
before(async () => {
  project = await createProject({}, {});
  process.env.LLM_PROVIDER = 'none';
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', directorRouter);
  await new Promise((resolve) => (server = app.listen(0, '127.0.0.1', resolve)));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => {
  await new Promise((resolve) => server.close(resolve));
  project.cleanup();
});

async function piece(params) {
  const res = await fetch(`${base}/director`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...{ projectId: project.projectId, adaptationId: project.adaptationId },
      directive: { action: 'motion_piece', prompt: 'One | and a half\nTwo\nThree', params },
    }),
  });
  const { jobId } = await res.json();
  for (let i = 0; i < 400; i++) {
    const job = getJob(jobId);
    if (['complete', 'error', 'cancelled'].includes(job.status)) return job.result;
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error('job did not finish');
}

test('the action has sound by default and none when its switch is off', async () => {
  const on = await piece({ theme: 'midnight', seed: 2 });
  const audio = on.tracks.filter((track) => track.type === 'audio');
  assert.deepEqual(audio.map((track) => track.name).slice(0, 2), SOUND_ROWS);
  assert.ok(audio[0].clips.length >= 2 && audio[1].clips.length === 3);
  assert.deepEqual(on.plan.sound, { key: 'D', scale: 'minor' });
  assert.match(on.notes.join('\n'), /Sound: 2 whooshes, 3 accents and a riser/);
  assert.deepEqual(withoutIds(await piece({ theme: 'midnight', seed: 2 })), withoutIds(on));
  const off = await piece({ theme: 'midnight', seed: 2, sound: false });
  assert.equal(
    off.tracks.flatMap((track) => (track.type === 'audio' ? track.clips : [])).length,
    0,
  );
  assert.equal(Object.hasOwn(off.plan, 'sound'), false);
  assert.doesNotMatch(off.notes.join('\n'), /Sound:/);
  assert.equal(off.duration, on.duration);
  // On brand — the default — the key is the project kit's.
  const branded = await piece({});
  assert.deepEqual(branded.plan.sound, { key: 'C', scale: 'major' });
});
