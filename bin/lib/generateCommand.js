/**
 * `nearedit generate` — generated clips from a shell: make what a
 * document's generated clips lack, turn an exported ComfyUI workflow into
 * a preset, or check a preset against a real ComfyUI.
 * Reference: docs/app-spec/GENERATE.md § Command line.
 * @module bin/lib/generateCommand
 */

import { UsageError, parseArgs } from './args.js';

/** @typedef {{ out: (line: string) => void, err: (line: string) => void }} Io */

const OPTIONS = {
  media: { type: /** @type {'list'} */ ('list') },
  standins: { type: /** @type {'flag'} */ ('flag') },
  id: { type: /** @type {'string'} */ ('string') },
  name: { type: /** @type {'string'} */ ('string') },
  to: { type: /** @type {'string'} */ ('string') },
  force: { type: /** @type {'flag'} */ ('flag') },
  run: { type: /** @type {'flag'} */ ('flag') },
  url: { type: /** @type {'string'} */ ('string') },
};

/**
 * @param {string[]} argv
 * @param {Io} io
 * @returns {Promise<number>} Exit code
 */
export async function generateCommand(argv, io) {
  const { values, rest } = parseArgs(argv, OPTIONS, 'generate');
  const [first, ...more] = rest;
  if (first === 'import') {
    if (more.length !== 1)
      throw new UsageError(
        'generate import takes one workflow file, exported in API format.',
        'generate',
      );
    return (await import('./generateImport.js')).importCommand(more[0], values, io);
  }
  if (first === 'check') {
    if (more.length > 1) throw new UsageError('generate check takes one preset id.', 'generate');
    return (await import('./generateCheck.js')).checkCommand(more[0] || 'still', values, io);
  }
  if (rest.length !== 1)
    throw new UsageError(
      'generate takes one document (an EDL JSON file), or: import <workflow>, check [preset].',
      'generate',
    );
  return (await import('./generateMake.js')).makeCommand(first, values, io);
}
