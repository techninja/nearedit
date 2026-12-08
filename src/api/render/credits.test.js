/**
 * The credits file of a render: `credits: 'txt' | 'md'` writes it beside
 * the video, the result and the list of renders name it, it is served and
 * it goes with the video when that is deleted.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getJob } from '../lib/jobs.js';
import { renderRouter } from '../render.js';
import * as kit from './testkit.js';

const { createClip, createEdl, createTrack } = kit;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FOREST = {
  ...{ title: 'Foggy forest', creator: 'A. Person', provider: 'openverse', license: 'cc-by-4.0' },
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  url: 'https://www.flickr.com/photos/a/1',
};
const EARTH = {
  ...{ title: 'The Earth from orbit', creator: 'NASA/JSC', provider: 'nasa', license: 'nasa' },
  url: 'https://images.nasa.gov/details/iss0001',
};

describe('render: the credits file', () => {
  const tmp = kit.scratch();
  const media = join(tmp.dir, 'media');
  const renders = join(tmp.dir, 'data', 'renders');
  const env = { ...process.env };
  let server;
  let base;

  const clip = (name, start, end, more = {}) =>
    createClip({
      ...{ sourceFile: join(media, name), sourceIn: 0, sourceOut: end - start },
      ...{ timelineStart: start, timelineEnd: end, ...more },
    });
  /** Two credited pictures after each other, and a clip that owes nothing. */
  const credited = () =>
    createEdl({
      resolution: '320x180',
      tracks: [
        createTrack('video', {
          clips: [
            clip('forest.png', 0, 1, { credit: FOREST }),
            clip('earth.png', 1, 2, { credit: EARTH }),
            clip('red.mp4', 2, 3),
          ],
        }),
      ],
    });
  const post = (body) =>
    fetch(`${base}/render`, {
      ...{ method: 'POST', headers: { 'content-type': 'application/json' } },
      body: JSON.stringify({ preset: 'draft', ...body }),
    });
  const rendered = async (body) => {
    const res = await post(body);
    assert.equal(res.status, 202, JSON.stringify(await res.clone().json()));
    const { jobId } = await res.json();
    for (let i = 0; i < 600; i++) {
      const job = getJob(jobId);
      if (['complete', 'error', 'cancelled'].includes(job.status)) return job;
      await sleep(50);
    }
    throw new Error('job did not finish');
  };

  before(async () => {
    process.env.NEAREDIT_DATA_DIR = join(tmp.dir, 'data');
    process.env.NEAREDIT_MEDIA_DIR = media;
    process.env.GLOBAL_MEDIA_PATHS = '';
    for (const dir of [media, renders]) mkdirSync(dir, { recursive: true });
    await kit.generate(join(media, 'red.mp4'), ['color=red:s=320x180:r=30:d=1']);
    await kit.generate(join(media, 'forest.png'), ['color=green:s=320x180'], ['-frames:v', '1']);
    await kit.generate(join(media, 'earth.png'), ['color=blue:s=320x180'], ['-frames:v', '1']);
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use('/api', renderRouter);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api`;
  });
  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    process.env = env;
    tmp.cleanup();
  });

  it('refuses a format it does not write', async () => {
    const res = await post({ edl: credited(), credits: 'pdf' });
    assert.equal(res.status, 422);
    assert.deepEqual((await res.json()).fields, { credits: 'Must be one of: txt, md' });
    assert.deepEqual(readdirSync(renders), []);
  });

  it('writes the credits beside the video, names them in the result and serves them', async () => {
    const job = await rendered({ edl: credited(), filename: 'trip', credits: 'txt' });
    assert.equal(job.status, 'complete', job.error);
    const { credits, creditsUrl, file, warnings } = job.result;
    assert.deepEqual(
      [file, credits, creditsUrl],
      [...['trip.mp4', 'trip.credits.txt', '/api/render/file/trip.credits.txt']],
    );
    assert.deepEqual(warnings, []);
    const text = readFileSync(join(renders, 'trip.credits.txt'), 'utf8');
    assert.equal(
      text,
      [
        'Credits',
        '',
        '“Foggy forest” by A. Person — CC BY 4.0 — https://www.flickr.com/photos/a/1',
        '“The Earth from orbit” — Image: NASA/JSC — https://images.nasa.gov/details/iss0001',
        '',
        'Pictures may have been cropped, resized or moved over for this video.',
        '',
      ].join('\n'),
    );
    const served = await fetch(`${base}/render/file/trip.credits.txt`);
    assert.equal(served.status, 200);
    assert.equal(await served.text(), text);
    const { data } = await (await fetch(`${base}/renders`)).json();
    const listed = data.find((one) => one.file === 'trip.mp4');
    assert.deepEqual([listed.credits, listed.creditsUrl], [credits, creditsUrl]);
    assert.equal(data.length, 1, 'the credits file is not listed as a render of its own');
    const gone = await fetch(`${base}/render/file/trip.mp4`, { method: 'DELETE' });
    assert.equal(gone.status, 204);
    assert.equal(existsSync(join(renders, 'trip.credits.txt')), false, 'deleted with its video');
  });

  it('writes Markdown with links, and only what a range render shows', async () => {
    const range = { start: 1, end: 3 };
    const job = await rendered({ edl: credited(), filename: 'part', credits: 'md', range });
    assert.equal(job.status, 'complete', job.error);
    assert.equal(job.result.credits, 'part.credits.md');
    assert.equal(
      readFileSync(join(renders, 'part.credits.md'), 'utf8'),
      '## Credits\n\n- “[The Earth from orbit](https://images.nasa.gov/details/iss0001)” — Image: NASA/JSC\n',
    );
    // Deleted on its own, the file is no longer part of the render.
    assert.equal(
      (await fetch(`${base}/render/file/part.credits.md`, { method: 'DELETE' })).status,
      204,
    );
    const { data } = await (await fetch(`${base}/renders`)).json();
    const listed = data.find((one) => one.file === 'part.mp4');
    assert.deepEqual([listed.credits, listed.creditsUrl], [undefined, undefined]);
  });

  it('warns instead of writing an empty file when nothing is owed', async () => {
    const edl = createEdl({
      resolution: '320x180',
      tracks: [createTrack('video', { clips: [clip('red.mp4', 0, 1)] })],
    });
    const job = await rendered({ edl, filename: 'plain', credits: 'txt' });
    assert.equal(job.status, 'complete', job.error);
    assert.equal(job.result.credits, undefined);
    assert.deepEqual(job.result.warnings, [
      'A credits file was asked for, but no clip carries a credit',
    ]);
    assert.ok(!readdirSync(renders).some((name) => name.includes('.credits.')));
    assert.ok(!readdirSync(renders).some((name) => name.startsWith('.work-')));
  });
});
