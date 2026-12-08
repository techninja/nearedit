/**
 * `importWorkflow` on fixture graphs: ComfyUI's own example and templates
 * (see fixtures/README.md for where each is from), and what it says about
 * a file it cannot use. Every header it writes must be one `readPreset`
 * accepts and its own workflow agrees with.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fillWorkflow,
  importWorkflow,
  readPreset,
  workflowProblems,
} from '../../src/utils/generate/index.js';

const fixture = (/** @type {string} */ name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

/** Import a fixture and make sure the header holds up. */
const imported = (/** @type {string} */ name) => {
  const workflow = fixture(name);
  const result = importWorkflow(workflow, { id: name });
  const { preset, problems } = readPreset(result.preset, name);
  assert.deepEqual(problems, [], `${name}: the header is one readPreset accepts`);
  assert.deepEqual(workflowProblems(preset, workflow), [], `${name}: every place exists`);
  return { ...result, workflow, read: preset };
};

describe('importWorkflow', () => {
  it('reads the classic still graph: both encoders, the seed, the latent, the save node', () => {
    const { preset, found, missing } = imported('classic');
    assert.deepEqual(preset.inputs, {
      ...{ prompt: ['6', 'text'], negative: ['7', 'text'], seed: ['3', 'seed'] },
      ...{ width: ['5', 'width'], height: ['5', 'height'] },
    });
    assert.deepEqual([preset.kind, preset.output, preset.backend], ['image', '9', 'comfyui']);
    assert.deepEqual(preset.limits, { sizes: [[512, 512]], multiple: 16, maxSeconds: 0 });
    assert.deepEqual(Object.keys(preset.knobs), ['steps', 'cfg', 'checkpoint']);
    assert.deepEqual(preset.knobs.steps.input, ['3', 'steps']);
    assert.equal(preset.knobs.checkpoint.default, 'v1-5-pruned-emaonly.safetensors');
    assert.deepEqual(preset.requires, ['CheckpointLoaderSimple: v1-5-pruned-emaonly.safetensors']);
    assert.deepEqual(missing, []);
    assert.equal(found[0], 'prompt → node 6 (CLIPTextEncode) text');
  });

  it('reads a text-to-video template: length, frame rate, the video saver', () => {
    const { preset, missing } = imported('wan21-t2v');
    assert.deepEqual(preset.inputs, {
      ...{ prompt: ['6', 'text'], negative: ['7', 'text'], seed: ['3', 'seed'] },
      ...{ width: ['40', 'width'], height: ['40', 'height'], frames: ['40', 'length'] },
      fps: ['49', 'fps'],
    });
    assert.deepEqual([preset.kind, preset.output], ['video', '50']);
    assert.deepEqual(preset.limits, {
      ...{
        sizes: [
          [832, 480],
          [480, 832],
          [640, 640],
        ],
        multiple: 16,
      },
      ...{ maxSeconds: 2.06, fps: 16, frames: { step: 4, offset: 1, max: 33 } },
    });
    assert.equal(preset.requires.length, 3);
    assert.deepEqual(missing, []);
  });

  it('follows the prompts through the node that passes them on, to a start picture', () => {
    const { preset } = imported('wan21-i2v');
    assert.deepEqual(preset.inputs.prompt, ['6', 'text']);
    assert.deepEqual(preset.inputs.negative, ['7', 'text']);
    assert.deepEqual(preset.inputs.start, ['52', 'image']);
    assert.deepEqual(
      [preset.inputs.width, preset.inputs.frames, preset.inputs.fps],
      [
        ['50', 'width'],
        ['50', 'length'],
        ['55', 'fps'],
      ],
    );
    const second = imported('wan22-ti2v').preset;
    assert.deepEqual(second.inputs.start, ['56', 'image']);
    assert.deepEqual(second.inputs.frames, ['55', 'length']);
    assert.deepEqual(second.limits.frames, { step: 4, offset: 1, max: 121 });
    assert.equal(second.limits.fps, 24);
  });

  it('maps only the sampler that adds noise, and steps that two samplers share', () => {
    const { preset, workflow, read } = imported('sdxl-refiner');
    assert.deepEqual(preset.inputs.seed, ['10', 'noise_seed']);
    // The last sampler is the refiner: its encoders are the ones that are found.
    assert.deepEqual(preset.inputs.prompt, ['15', 'text']);
    assert.deepEqual(preset.inputs.negative, ['16', 'text']);
    assert.deepEqual(preset.knobs.steps.input, [
      ['11', 'steps'],
      ['10', 'steps'],
    ]);
    const graph = fillWorkflow(workflow, read, { seed: 5, knobs: { steps: 30 } });
    assert.deepEqual([graph['10'].inputs.noise_seed, graph['11'].inputs.noise_seed], [5, 0]);
    assert.deepEqual([graph['10'].inputs.steps, graph['11'].inputs.steps], [30, 30]);
  });

  it('says so when a workflow has no negative prompt of its own', () => {
    const { preset, missing } = imported('custom-sampler');
    assert.deepEqual(preset.inputs, {
      ...{ prompt: ['6', 'text'], seed: ['25', 'noise_seed'] },
      ...{ width: ['30', 'value'], height: ['27', 'height'] },
    });
    assert.deepEqual(missing, ['No negative prompt of its own: “negative” is left unmapped.']);
    assert.deepEqual(preset.limits.sizes, [
      [1344, 768],
      [768, 1344],
      [1024, 1024],
    ]);
    assert.equal(preset.knobs.steps, undefined, 'the steps sit in a scheduler node');
    const schnell = imported('flux-schnell');
    assert.deepEqual(schnell.preset.inputs.negative, ['33', 'text']);
  });

  it('refuses the editor’s own format and anything that is no workflow', () => {
    const editor = importWorkflow(fixture('editor-format'));
    assert.equal(editor.preset, null);
    assert.match(editor.missing[0], /Export \(API\)/);
    assert.equal(importWorkflow({ nodes: 3 }).preset, null);
    assert.equal(importWorkflow([]).preset, null);
  });

  it('says what it could not find instead of guessing', () => {
    const bare = { 1: { class_type: 'LoadImage', inputs: { image: 'a.png' } } };
    const { preset, missing } = importWorkflow(bare, { id: 'Bad Id' });
    assert.equal(preset.id, 'imported');
    assert.deepEqual(preset.inputs, { start: ['1', 'image'] });
    assert.ok(missing.length >= 5);
    assert.match(missing[0], /No node that saves/);
    assert.notDeepEqual(readPreset(preset).problems, []);
  });
});
