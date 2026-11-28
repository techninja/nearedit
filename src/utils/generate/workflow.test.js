import { describe as suite, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  basisText,
  describe,
  fillWorkflow,
  generateKey,
  isApiWorkflow,
  isEditorWorkflow,
  planRequest,
  presetTargets,
  readPreset,
  workflowProblems,
} from './index.js';

const read = (/** @type {string} */ path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const SHIPPED = '../../../workflows/still/';
const WORKFLOW = read(`${SHIPPED}workflow.json`);
const { preset: STILL, problems: STILL_PROBLEMS } = readPreset(read(`${SHIPPED}preset.json`));
const EDITOR = read('../../../tests/generate/fixtures/editor-format.json');

suite('the shipped still preset', () => {
  it('is a header without problems over a workflow in API format', () => {
    assert.deepEqual(STILL_PROBLEMS, []);
    assert.equal(isApiWorkflow(WORKFLOW), true);
    assert.deepEqual(workflowProblems(STILL, WORKFLOW), []);
    assert.match(STILL.note, /Not yet run on a real ComfyUI/);
    assert.deepEqual(
      Object.values(WORKFLOW).map((node) => node.class_type),
      [
        ...['KSampler', 'CheckpointLoaderSimple', 'EmptyLatentImage', 'CLIPTextEncode'],
        ...['CLIPTextEncode', 'VAEDecode', 'SaveImage'],
      ],
    );
  });
});

suite('fillWorkflow', () => {
  const values = {
    ...{ prompt: 'a forest', negative: 'people', seed: 77, width: 1344, height: 768 },
    knobs: {
      steps: 30,
      cfg: 5.5,
      sampler: 'dpmpp_2m',
      scheduler: 'karras',
      checkpoint: 'mine.safetensors',
    },
  };

  it('writes the request where the header says, into a copy', () => {
    const before = JSON.stringify(WORKFLOW);
    const graph = fillWorkflow(WORKFLOW, STILL, values);
    assert.equal(JSON.stringify(WORKFLOW), before, 'the workflow is not changed');
    assert.equal(graph['6'].inputs.text, 'a forest');
    assert.equal(graph['7'].inputs.text, 'people');
    assert.deepEqual(
      [graph['3'].inputs.seed, graph['3'].inputs.steps, graph['3'].inputs.cfg],
      [77, 30, 5.5],
    );
    assert.deepEqual([graph['5'].inputs.width, graph['5'].inputs.height], [1344, 768]);
    assert.equal(graph['4'].inputs.ckpt_name, 'mine.safetensors');
    assert.equal(graph['3'].inputs.sampler_name, 'dpmpp_2m');
    assert.deepEqual(graph['3'].inputs.model, ['4', 0], 'links stay');
    assert.equal(graph['5'].inputs.batch_size, 1, 'what is not mapped stays');
  });

  it('writes one field to several places, and a start picture only when there is one', () => {
    const { preset } = readPreset({
      ...{ id: 'two', kind: 'video', backend: 'comfyui', workflow: 'w.json' },
      inputs: {
        ...{
          prompt: ['6', 'text'],
          seed: [
            ['3', 'seed'],
            ['5', 'batch_size'],
          ],
        },
        ...{ start: ['4', 'ckpt_name'], frames: ['5', 'width'], fps: ['3', 'cfg'] },
      },
    });
    const graph = fillWorkflow(WORKFLOW, preset, {
      prompt: 'p',
      seed: 9,
      start: '',
      frames: 81,
      fps: 16,
    });
    assert.deepEqual([graph['3'].inputs.seed, graph['5'].inputs.batch_size], [9, 9]);
    assert.equal(graph['4'].inputs.ckpt_name, WORKFLOW['4'].inputs.ckpt_name);
    assert.deepEqual([graph['5'].inputs.width, graph['3'].inputs.cfg], [81, 16]);
    const started = fillWorkflow(WORKFLOW, preset, { start: 'nearedit/abc.png' });
    assert.equal(started['4'].inputs.ckpt_name, 'nearedit/abc.png');
    assert.equal(started['6'].inputs.text, '', 'a field without a value is left as it is');
    assert.equal(presetTargets(preset).length, 6);
  });
});

suite('workflowProblems', () => {
  it('names what a header maps that the workflow does not have', () => {
    const { preset } = readPreset({
      ...{ id: 'off', kind: 'image', backend: 'comfyui', workflow: 'w.json', output: '99' },
      inputs: { prompt: ['60', 'text'], seed: ['3', 'noise_seed'] },
      knobs: { steps: { input: ['3', 'stepz'], type: 'number', default: 20 } },
    });
    assert.deepEqual(workflowProblems(preset, WORKFLOW), [
      { path: 'inputs.prompt', message: 'names node 60, which the workflow does not have' },
      {
        path: 'inputs.seed',
        message: 'names input "noise_seed" of node 3 (KSampler), which it does not have',
      },
      {
        path: 'knobs.steps.input',
        message: 'names input "stepz" of node 3 (KSampler), which it does not have',
      },
      { path: 'output', message: 'names node 99, which is not there' },
    ]);
  });

  it('tells the editor’s own format from the format ComfyUI runs', () => {
    assert.equal(isEditorWorkflow(EDITOR), true);
    assert.equal(isApiWorkflow(EDITOR), false);
    assert.match(workflowProblems(STILL, EDITOR)[0].message, /Export \(API\)/);
    assert.equal(
      workflowProblems(STILL, { a: 1 })[0].message,
      'is not a ComfyUI workflow in API format',
    );
    assert.equal(isApiWorkflow({}), false);
  });
});

suite('planRequest', () => {
  const context = {
    preset: STILL,
    revision: 'abc123',
    width: 1920,
    height: 1080,
    fps: 30,
    seconds: 5,
  };
  const generate = { kind: 'image', prompt: 'a forest', seed: 7, settings: { steps: 99, cfg: 4 } };

  it('decides the size, gives every knob its value and knows the key', () => {
    const request = planRequest(generate, context);
    assert.deepEqual([request.width, request.height], [1344, 768]);
    assert.deepEqual([request.frames, request.fps, request.seconds], [0, 0, 0]);
    assert.equal(request.basis, 'comfyui|abc123|1344x768|0f@0|');
    assert.equal(request.key, generateKey(describe(generate), request.basis));
    assert.deepEqual(request.knobs, {
      ...{ checkpoint: 'sd_xl_base_1.0.safetensors', steps: 60, cfg: 4 },
      ...{ sampler: 'euler', scheduler: 'normal' },
    });
    assert.deepEqual([request.backend, request.preset, request.notes], ['comfyui', 'still', []]);
    assert.equal(planRequest(generate, { ...context, width: 1080, height: 1920 }).width, 768);
  });

  it('has another key for another revision, shape or start picture — the same for the same', () => {
    const key = planRequest(generate, context).key;
    assert.equal(planRequest({ ...generate }, { ...context }).key, key);
    const others = [
      planRequest(generate, { ...context, revision: 'abc124' }),
      planRequest(generate, { ...context, width: 1080, height: 1080 }),
      planRequest(generate, { ...context, start: '/p/a.png', startId: '10-20' }),
      planRequest(generate, { ...context, backend: 'standin' }),
    ];
    assert.equal(new Set([key, ...others.map((one) => one.key)]).size, 5);
    assert.equal(planRequest(generate, { ...context, seconds: 9, fps: 24 }).key, key, 'a still');
  });

  it('gives a video what the preset can make, and says so', () => {
    const { preset } = readPreset({
      ...{ id: 'wan', name: 'Wan 2.1', kind: 'video', backend: 'comfyui', workflow: 'w.json' },
      inputs: { prompt: ['6', 'text'] },
      limits: {
        ...{ sizes: [[832, 480]], maxSeconds: 5, fps: 16 },
        frames: { step: 4, offset: 1, max: 81 },
      },
    });
    const video = { kind: 'video', prompt: 'a fox' };
    const short = planRequest(video, { ...context, preset, seconds: 3 });
    assert.deepEqual([short.frames, short.fps, short.notes], [49, 16, []]);
    assert.equal(
      short.basis,
      basisText({
        backend: 'comfyui',
        revision: 'abc123',
        width: 832,
        height: 480,
        frames: 49,
        fps: 16,
      }),
    );
    const long = planRequest(video, { ...context, preset, seconds: 12 });
    assert.equal(long.frames, 81);
    assert.deepEqual(long.notes, ['Asked for 12 s; “Wan 2.1” makes 5.06 s']);
    assert.notEqual(long.key, short.key);
  });
});
