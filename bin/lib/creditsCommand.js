/**
 * `nearedit credits` — the credits a document owes, as a text file: the
 * file a render saves beside its video when asked for `credits`.
 * @module bin/lib/creditsCommand
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { CREDIT_FORMATS, creditsName, creditsText } from '#utils/stock/index.js';
import { readSource } from '../../src/api/lib/sidecar.js';
import { UsageError, parseArgs } from './args.js';
import { creditFindings } from './creditsCheck.js';
import { byLevel, describe, loadDocument } from './document.js';

const OPTIONS = {
  format: { type: /** @type {'string'} */ ('string'), choices: [...CREDIT_FORMATS] },
  output: { short: 'o', type: /** @type {'string'} */ ('string') },
  media: { type: /** @type {'list'} */ ('list') },
};

/**
 * @param {string[]} argv
 * @param {{ out: (line: string) => void, err: (line: string) => void }} io
 * @returns {Promise<number>} Exit code
 */
export async function creditsCommand(argv, io) {
  const { values, rest } = parseArgs(argv, OPTIONS, 'credits');
  if (rest.length !== 1)
    throw new UsageError('credits takes one document: an EDL JSON file.', 'credits');
  // The format: as asked, else what the output's name says, else plain text.
  const named = extname(values.output || '')
    .slice(1)
    .toLowerCase();
  const format = values.format || (CREDIT_FORMATS.includes(named) ? named : 'txt');
  const loaded = loadDocument(rest[0], { media: values.media });
  // Missing footage does not stop a credits file; what is wrong is said. Only the sidecars
  // of media the document may read are opened.
  const allowed = new Set(loaded.media);
  const about = creditFindings(loaded.edl, (file) => (allowed.has(file) ? readSource(file) : null));
  for (const line of describe([...byLevel(loaded.findings).errors, ...about])) io.err(line);
  const text = creditsText(loaded.edl, { format });
  if (!text) {
    io.err(`${loaded.file}: no clip that is seen or heard carries a credit — nothing was written`);
    return 0;
  }
  const target = values.output || creditsName(loaded.file, format);
  const output = resolve(extname(target) ? target : `${target}.${format}`);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, text);
  io.out(output);
  return 0;
}
