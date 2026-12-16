import { describe as suite, it } from 'node:test';
import assert from 'node:assert/strict';
import { paramControls } from '#utils/inspector/paramControls.js';
import {
  chooseFrames,
  chooseSize,
  cleanLimits,
  knobValue,
  presetKnobs,
  readPreset,
  resolveKnobs,
  targetsOf,
} from './index.js';

/** The header of GENERATE.md. */
const STILL = {
  ...{ id: 'still', name: 'Still picture', kind: 'image', backend: 'comfyui' },
  workflow: 'workflow.json',
  inputs: {
    ...{ prompt: ['6', 'text'], negative: ['7', 'text'], seed: ['3', 'seed'] },
    ...{ width: ['5', 'width'], height: ['5', 'height'] },
  },
  output: '9',
  limits: {
    sizes: [
      [1280, 720],
      [720, 1280],
      [1024, 1024],
    ],
    multiple: 16,
    maxSeconds: 0,
  },
  knobs: {
    steps: { input: ['3', 'steps'], type: 'number', min: 1, max: 50, default: 20, label: 'Steps' },
  },
  ...{ model: 'Stable Diffusion 1.5', license: 'CreativeML Open RAIL-M' },
  requires: ['v1-5-pruned-emaonly.safetensors in models/checkpoints'],
};
const WAN = cleanLimits({
  sizes: [
    [832, 480],
    [480, 832],
  ],
  ...{ multiple: 16, maxSeconds: 5, fps: 16, frames: { step: 4, offset: 1, max: 81 } },
});

suite('readPreset', () => {
  it('reads the documented header without a complaint', () => {
    const { preset, problems } = readPreset(STILL);
    assert.deepEqual(problems, []);
    assert.equal(preset.id, 'still');
    assert.deepEqual(preset.inputs.prompt, ['6', 'text']);
    assert.deepEqual(preset.limits.sizes[1], [720, 1280]);
    assert.deepEqual(preset.limits.frames, { step: 1, offset: 0, max: 0 });
    assert.equal(preset.knobs.steps.max, 50);
    assert.equal(preset.note, '');
  });

  it('takes its id from its folder, and one field to several places', () => {
    const { id: _id, ...unnamed } = STILL;
    const two = [
      ['3', 'noise_seed'],
      ['11', 'noise_seed'],
    ];
    const { preset, problems } = readPreset(
      { ...unnamed, inputs: { ...STILL.inputs, seed: two } },
      'mine',
    );
    assert.deepEqual(problems, []);
    assert.equal(preset.id, 'mine');
    assert.deepEqual(preset.inputs.seed, two);
    assert.deepEqual(targetsOf(preset.inputs.seed), two);
    assert.deepEqual(targetsOf(preset.inputs.prompt), [['6', 'text']]);
    assert.deepEqual(targetsOf('6.text'), []);
    assert.deepEqual(targetsOf([['6', 'text'], ['7']]), []);
  });

  it('says in plain words what is wrong with a header', () => {
    const bad = {
      ...{ id: 'My Preset', kind: 'film', backend: 'cloud', workflow: '../w.json' },
      inputs: { prompt: '6.text', colour: ['1', 'c'] },
      knobs: { steps: { type: 'dial' }, cfg: { type: 'number', default: 7 } },
    };
    const paths = readPreset(bad).problems.map((problem) => problem.path);
    assert.deepEqual(paths, [
      ...['id', 'kind', 'backend', 'workflow', 'inputs.prompt', 'inputs.colour'],
      ...['inputs.prompt', 'knobs.steps', 'knobs.cfg.input'],
    ]);
    assert.equal(readPreset(null).problems[0].message, 'must be a JSON object');
    const own = readPreset({
      id: 'mine',
      kind: 'image',
      backend: 'command',
      knobs: { steps: { type: 'number', default: 4 } },
    });
    assert.deepEqual(own.problems, [], 'a program of one’s own needs no workflow');
  });
});

suite('knobs', () => {
  const { preset } = readPreset({
    ...STILL,
    knobs: {
      ...STILL.knobs,
      sampler: {
        input: ['3', 'sampler_name'],
        type: 'select',
        options: ['euler', 'dpmpp_2m'],
        default: 'euler',
      },
      checkpoint: {
        input: ['4', 'ckpt_name'],
        type: 'text',
        default: 'v1-5.safetensors',
        label: 'Checkpoint',
      },
      tiled: { input: ['8', 'tiled'], type: 'boolean', default: false },
    },
  });

  it('are parameter specs the inspector builds its controls from', () => {
    const schema = presetKnobs(preset);
    assert.deepEqual(schema.steps, {
      type: 'number',
      default: 20,
      label: 'Steps',
      min: 1,
      max: 50,
    });
    assert.equal(schema.sampler.label, 'sampler');
    const controls = paramControls(schema, { steps: 30 }, 'generate.settings');
    assert.deepEqual(
      controls.map(({ name, type, value, path }) => [name, type, value, path]),
      [
        ['steps', 'number', 30, 'generate.settings.steps'],
        ['sampler', 'select', 'euler', 'generate.settings.sampler'],
        ['checkpoint', 'text', 'v1-5.safetensors', 'generate.settings.checkpoint'],
        ['tiled', 'boolean', false, 'generate.settings.tiled'],
      ],
    );
    assert.equal(controls[0].slider, true);
  });

  it('give every knob its value: the setting when usable, the default otherwise', () => {
    const values = resolveKnobs(preset, { steps: 900, sampler: 'magic', tiled: 'true', other: 1 });
    assert.deepEqual(values, {
      steps: 50,
      sampler: 'euler',
      checkpoint: 'v1-5.safetensors',
      tiled: true,
    });
    assert.equal(knobValue(preset.knobs.steps, '12'), 12);
    assert.deepEqual(resolveKnobs(null, { steps: 3 }), {});
  });
});

suite('size and length', () => {
  const { limits } = readPreset(STILL).preset;

  it('chooses the size whose shape is nearest the timeline’s', () => {
    assert.deepEqual(chooseSize(limits, 1920, 1080), { width: 1280, height: 720 });
    assert.deepEqual(chooseSize(limits, 1080, 1920), { width: 720, height: 1280 });
    assert.deepEqual(chooseSize(limits, 1080, 1080), { width: 1024, height: 1024 });
    assert.deepEqual(chooseSize(limits, 1080, 1350), { width: 1024, height: 1024 });
    const two = cleanLimits({
      sizes: [
        [512, 512],
        [1024, 1024],
      ],
    });
    assert.deepEqual(chooseSize(two, 1080, 1080), { width: 1024, height: 1024 }, 'then by area');
  });

  it('brings the timeline’s own size onto the multiple when no sizes are listed', () => {
    const free = cleanLimits({ multiple: 16 });
    assert.deepEqual(chooseSize(free, 1920, 1080), { width: 1920, height: 1072 });
    assert.deepEqual(chooseSize(free, 3840, 2160), { width: 2048, height: 1152 });
    assert.deepEqual(chooseSize(cleanLimits({ maxSide: 1280, multiple: 2 }), 1080, 1920), {
      ...{ width: 720, height: 1280 },
    });
    assert.deepEqual(chooseSize(free, 0, NaN), { width: 1280, height: 720 });
  });

  it('turns seconds into frames the model accepts, never more than it makes', () => {
    assert.deepEqual(chooseFrames(WAN, 5, 30), {
      ...{ frames: 81, fps: 16, seconds: 81 / 16, shortened: false },
    });
    assert.deepEqual(chooseFrames(WAN, 3, 30), {
      ...{ frames: 49, fps: 16, seconds: 49 / 16, shortened: false },
    });
    assert.equal(chooseFrames(WAN, 3.1, 30).frames, 53, 'the smallest count that covers the wish');
    const long = chooseFrames(WAN, 12, 30);
    assert.deepEqual([long.frames, long.shortened], [81, true]);
    assert.equal(chooseFrames(WAN, 0.05, 30).frames, 5, 'at least one step');
    const plain = chooseFrames(cleanLimits({}), 2, 24);
    assert.deepEqual(plain, { frames: 48, fps: 24, seconds: 2, shortened: false });
    assert.equal(chooseFrames(cleanLimits({ frames: { max: 30 } }), 2, 24).frames, 30);
  });

  it('reads limits out of anything', () => {
    assert.deepEqual(cleanLimits('x'), {
      ...{ sizes: [], multiple: 8, maxSide: 2048, maxSeconds: 0, fps: 0 },
      frames: { step: 1, offset: 0, max: 0 },
    });
    assert.deepEqual(cleanLimits({ sizes: [[8, 8], 'x', [640.4, 480]] }).sizes, [[640, 480]]);
  });
});
