/**
 * The presets that are no files: Ollama and a program of the user's own
 * have no workflow, so each is offered as a preset of its own name —
 * `ollama`, `command` (pictures) and `command-video` — when it is there.
 * A folder of the same name in the preset store wins.
 * @module api/generate/builtin
 */

import { readPreset } from '#utils/generate/index.js';
import { getConfig } from '../lib/config.js';
import { availability } from './availability.js';
import { BACKENDS } from './backends/index.js';
import { commandRevision } from './backends/command.js';

/** @typedef {import('./presets.js').Loaded} Loaded */
/** @typedef {import('./backends/types.js').Availability} Availability */

/**
 * @param {object} header
 * @param {string} revision
 * @returns {Loaded} A preset that is no file
 */
function builtin(header, revision) {
  const { preset, problems } = readPreset(header);
  return { preset, workflow: null, revision, origin: 'builtin', folder: '', problems };
}

/**
 * The presets Ollama and the user's program stand for, when they are there.
 * @param {boolean} fresh
 * @returns {Promise<import('./choose.js').Candidate[]>}
 */
export async function builtins(fresh) {
  /** @type {import('./choose.js').Candidate[]} */
  const out = [];
  const [ollama, command] = await Promise.all([
    availability('ollama', fresh),
    availability('command', fresh),
  ]);
  const add = (
    /** @type {string} */ id,
    /** @type {Availability} */ state,
    /** @type {object} */ header,
    revision = '',
  ) => void out.push({ loaded: builtin(header, revision), backend: BACKENDS[id], state });
  if (ollama.available) {
    const sizes = [
      [1024, 1024],
      [1280, 720],
      [720, 1280],
      [1216, 832],
      [832, 1216],
    ];
    const steps = {
      type: 'number',
      min: 0,
      max: 100,
      step: 1,
      default: 0,
      label: 'Steps (0: the model’s own)',
    };
    add(
      'ollama',
      ollama,
      {
        ...{ id: 'ollama', name: `Ollama — ${ollama.model}`, kind: 'image', backend: 'ollama' },
        ...{ limits: { sizes, multiple: 16 }, knobs: { steps } },
        ...{ model: ollama.model, license: ollama.license },
      },
      `ollama:${ollama.model}`,
    );
  }
  const revision = `command:${commandRevision(getConfig().generate.command.trim())}`;
  for (const kind of command.available ? command.makes : []) {
    const id = kind === 'image' ? 'command' : `command-${kind}`;
    const header = {
      id,
      name: 'Your own generator',
      kind,
      backend: 'command',
      limits: { multiple: 8 },
    };
    add(
      'command',
      command,
      { ...header, model: command.model, license: command.license },
      revision,
    );
  }
  return out;
}
