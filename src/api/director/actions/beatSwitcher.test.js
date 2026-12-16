import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createEdl } from '#utils/edl/factory.js';
import { makeContext } from '../testing/context.js';
import { beatGrid, createProject } from '../testing/fixtures.js';
import { checkResult } from '../testing/invariants.js';
import { beatSwitcher } from './beatSwitcher.js';

const projects = [];
after(() => projects.forEach((p) => p.cleanup()));
const use = async (promise) => {
  const p = await promise;
  projects.push(p);
  return p;
};

function run(project, params = {}) {
  return makeContext(
    project,
    { action: 'beat_switcher', params },
    { edl: createEdl({ fps: 30, resolution: '1920x1080' }) },
  ).then((ctx) => {
    const result = beatSwitcher(ctx);
    const durations = Object.fromEntries(ctx.media.map((m) => [m.filePath, m.duration]));
    assert.deepEqual(checkResult(result, { fps: 30, durations, roots: [project.dir] }), []);
    return { result, ctx };
  });
}

test('fills the video track with clips cycled on every beat', async () => {
  const beats = beatGrid(120, 8, 0); // 120 BPM, 8s, starting at 0 → 16 beats
  const project = await use(
    createProject({
      'music.wav': { duration: 8, sidecar: { beats, bpm: 120 } },
      'a.mp4': { duration: 10, size: '320x180' },
      'b.mp4': { duration: 10, size: '320x180' },
    }),
  );
  const { result } = await run(project, {
    audioFile: project.paths['music.wav'],
    clips: JSON.stringify([project.paths['a.mp4'], project.paths['b.mp4']]),
    every: '1',
  });

  const video = result.tracks.find((t) => t.type === 'video' && t.index === 0);
  assert.ok(video, 'video track present');
  // 120 BPM over 8s = 16 beats → 16 intervals
  assert.equal(video.clips.length, 16);
  // clips alternate a/b
  assert.ok(video.clips[0].sourceFile.endsWith('a.mp4'));
  assert.ok(video.clips[1].sourceFile.endsWith('b.mp4'));
  assert.ok(video.clips[2].sourceFile.endsWith('a.mp4'));
  // each clip is 0.5s (60/120)
  const beatLen = 60 / 120;
  for (const clip of video.clips) {
    assert.ok(
      Math.abs(clip.timelineEnd - clip.timelineStart - beatLen) < 0.02,
      `clip length ${clip.timelineEnd - clip.timelineStart}`,
    );
  }
  // timeline is contiguous
  for (let i = 1; i < video.clips.length; i++) {
    assert.ok(
      Math.abs(video.clips[i].timelineStart - video.clips[i - 1].timelineEnd) < 1e-6,
      `gap before clip ${i}`,
    );
  }
  assert.match(result.summary, /Beat switcher: 16 clips from 2 sources/);
  assert.equal(result.mode, 'replace');
});

test('every:2 halves the cut count', async () => {
  const beats = beatGrid(120, 8, 0);
  const project = await use(
    createProject({
      'music.wav': { duration: 8, sidecar: { beats, bpm: 120 } },
      'clip.mp4': { duration: 20, size: '320x180' },
    }),
  );
  const { result } = await run(project, {
    audioFile: project.paths['music.wav'],
    clips: JSON.stringify([project.paths['clip.mp4']]),
    every: '2',
  });
  const video = result.tracks.find((t) => t.type === 'video' && t.index === 0);
  assert.equal(video.clips.length, 8); // 16 beats / 2
  assert.match(result.summary, /every 2nd beat/);
});

test('duration param limits the covered span', async () => {
  const beats = beatGrid(60, 20, 0); // 60 BPM, 20s → 20 beats
  const project = await use(
    createProject({
      'music.wav': { duration: 20, sidecar: { beats, bpm: 60 } },
      'clip.mp4': { duration: 30, size: '320x180' },
    }),
  );
  const { result } = await run(project, {
    audioFile: project.paths['music.wav'],
    clips: JSON.stringify([project.paths['clip.mp4']]),
    every: '1',
    duration: 5,
  });
  const video = result.tracks.find((t) => t.type === 'video' && t.index === 0);
  // 60 BPM → 1 beat/s, 5s → 5 clips
  assert.equal(video.clips.length, 5);
  assert.ok(video.clips.at(-1).timelineEnd <= 5 + 1e-6);
});

test('throws 422 when audio file has no beats', async () => {
  const project = await use(
    createProject({
      'music.wav': { duration: 8, sidecar: { bpm: 120 } }, // no beats array
      'clip.mp4': { duration: 10, size: '320x180' },
    }),
  );
  const ctx = await makeContext(
    project,
    {
      action: 'beat_switcher',
      params: {
        audioFile: project.paths['music.wav'],
        clips: JSON.stringify([project.paths['clip.mp4']]),
      },
    },
    { edl: createEdl() },
  );
  assert.throws(() => beatSwitcher(ctx), { status: 422, message: /no beat analysis/ });
});

test('throws 422 when audioFile is missing', async () => {
  const project = await use(createProject({ 'clip.mp4': { duration: 5, size: '320x180' } }));
  const ctx = await makeContext(
    project,
    { action: 'beat_switcher', params: { clips: JSON.stringify([project.paths['clip.mp4']]) } },
    { edl: createEdl() },
  );
  assert.throws(() => beatSwitcher(ctx), { status: 422, message: /audioFile is required/ });
});

test('throws 422 when clips array is empty', async () => {
  const beats = beatGrid(120, 4, 0);
  const project = await use(
    createProject({ 'music.wav': { duration: 4, sidecar: { beats, bpm: 120 } } }),
  );
  const ctx = await makeContext(
    project,
    {
      action: 'beat_switcher',
      params: {
        audioFile: project.paths['music.wav'],
        clips: '[]',
      },
    },
    { edl: createEdl() },
  );
  assert.throws(() => beatSwitcher(ctx), { status: 422, message: /clips is required/ });
});

test('sourceIn cycles through a clip so repeated uses show different parts', async () => {
  const beats = beatGrid(120, 4, 0); // 8 beats, 0.5s each
  const project = await use(
    createProject({
      'music.wav': { duration: 4, sidecar: { beats, bpm: 120 } },
      'clip.mp4': { duration: 20, size: '320x180' },
    }),
  );
  const { result } = await run(project, {
    audioFile: project.paths['music.wav'],
    clips: JSON.stringify([project.paths['clip.mp4']]),
    every: '1',
  });
  const video = result.tracks.find((t) => t.type === 'video' && t.index === 0);
  // Each successive use of the single clip should start where the last left off
  for (let i = 1; i < video.clips.length; i++) {
    assert.ok(
      video.clips[i].sourceIn >= video.clips[i - 1].sourceIn,
      `clip ${i} sourceIn ${video.clips[i].sourceIn} should advance`,
    );
  }
});
