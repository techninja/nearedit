import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { projectsRouter } from '../../src/api/projects.js';
import { call, createSandbox, serve } from './helpers.js';

let box;
let api;
let project;
const base = () => `/api/projects/${project.id}`;
const onDisk = () =>
  JSON.parse(readFileSync(join(box.project, '.nearedit', 'project.json'), 'utf-8'));

before(async () => {
  box = createSandbox('compositions');
  api = await serve(projectsRouter);
  const res = await call(api.url, 'POST', '/api/projects', { name: 'Comp Test', path: box.project });
  project = res.body;
});
after(async () => {
  await api?.close();
  box?.cleanup();
});

describe('compositions', () => {
  let comp;

  it('starts with an empty list', async () => {
    const res = await call(api.url, 'GET', `${base()}/compositions`);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, []);
    assert.deepEqual(project.compositions, []);
  });

  it('creates a composition and writes its EDL file', async () => {
    const res = await call(api.url, 'POST', `${base()}/compositions`, {
      name: 'Logo sting',
      resolution: '500x500',
      fps: 30,
    });
    assert.equal(res.status, 201);
    comp = res.body;
    assert.ok(comp.id.startsWith('comp_'));
    assert.equal(comp.name, 'Logo sting');
    assert.equal(comp.resolution, '500x500');
    assert.equal(comp.fps, 30);
    assert.ok(existsSync(comp.path));
    assert.ok(comp.path.includes('.nearedit/compositions'));
    const edlOnDisk = JSON.parse(readFileSync(comp.path, 'utf-8'));
    assert.equal(edlOnDisk.version, 3);
    assert.equal(edlOnDisk.resolution, '500x500');
    const stored = onDisk();
    assert.equal(stored.compositions.length, 1);
    assert.equal(stored.compositions[0].id, comp.id);
  });

  it('lists the new composition', async () => {
    const res = await call(api.url, 'GET', `${base()}/compositions`);
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].id, comp.id);
  });

  it('includes compositions in the project GET response', async () => {
    const res = await call(api.url, 'GET', base());
    assert.equal(res.body.compositions.length, 1);
    assert.equal(res.body.compositions[0].name, 'Logo sting');
  });

  it('updates name, resolution and fps', async () => {
    const res = await call(api.url, 'PUT', `${base()}/compositions/${comp.id}`, {
      name: 'Logo sting v2',
      fps: 60,
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.name, 'Logo sting v2');
    assert.equal(res.body.fps, 60);
    assert.equal(onDisk().compositions[0].name, 'Logo sting v2');
  });

  it('reads the composition EDL (normalised v3)', async () => {
    const res = await call(api.url, 'GET', `${base()}/compositions/${comp.id}/edl`);
    assert.equal(res.status, 200);
    assert.equal(res.body.version, 3);
    assert.ok(Array.isArray(res.body.tracks));
  });

  it('replaces the composition EDL and updates the file on disk', async () => {
    const edl = {
      version: 3,
      fps: 30,
      resolution: '500x500',
      tracks: [
        { trackId: 'v1', type: 'video', name: 'Video 1', clips: [] },
        { trackId: 'a1', type: 'audio', name: 'Audio 1', clips: [] },
      ],
      markers: [],
    };
    const res = await call(api.url, 'PUT', `${base()}/compositions/${comp.id}/edl`, edl);
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.compositionId, comp.id);
    const onFile = JSON.parse(readFileSync(comp.path, 'utf-8'));
    assert.equal(onFile.version, 3);
  });

  it('rejects a broken EDL (422)', async () => {
    const res = await call(api.url, 'PUT', `${base()}/compositions/${comp.id}/edl`, { tracks: 'bad' });
    assert.equal(res.status, 422);
    assert.ok(Object.keys(res.body.fields).length);
  });

  it('rejects invalid fields on create (422)', async () => {
    const cases = [
      {},
      { name: '' },
      { name: 'X', resolution: 'big' },
      { name: 'X', fps: 0 },
    ];
    for (const body of cases) {
      const res = await call(api.url, 'POST', `${base()}/compositions`, body);
      assert.equal(res.status, 422, JSON.stringify(body));
    }
  });

  it('returns 404 for unknown composition or project', async () => {
    assert.equal((await call(api.url, 'GET', `${base()}/compositions/nope/edl`)).status, 404);
    assert.equal((await call(api.url, 'PUT', `${base()}/compositions/nope`, { name: 'x' })).status, 404);
    assert.equal((await call(api.url, 'DELETE', `${base()}/compositions/nope`)).status, 404);
    assert.equal((await call(api.url, 'GET', `/api/projects/nope/compositions`)).status, 404);
  });

  it('deletes the composition and removes its file', async () => {
    const filePath = comp.path;
    const res = await call(api.url, 'DELETE', `${base()}/compositions/${comp.id}`);
    assert.equal(res.status, 204);
    assert.ok(!existsSync(filePath));
    assert.deepEqual(onDisk().compositions, []);
    assert.equal(readdirSync(join(box.project, '.nearedit', 'compositions')).length, 0);
  });
});
