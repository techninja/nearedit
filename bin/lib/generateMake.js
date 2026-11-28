/**
 * `nearedit generate <edl.json>` — make what the generated clips of a
 * document still lack, with the server's own pipeline, into
 * `.nearedit/generate/` beside the document. Loading the document
 * afterwards finds the files (`generateClips.js`). A clip that cannot be
 * generated gets its stand-in instead — a card with the prompt, silence of
 * the right length for narration — and the command says why.
 * @module bin/lib/generateMake
 */

import { existsSync, realpathSync } from 'node:fs';
import { generatedClips } from '#utils/edl/index.js';
import { canonicalJson } from '#utils/web/key.js';
import { isInside } from '../../src/api/lib/paths.js';
import { byLevel, describe, DocumentError, loadDocument } from './document.js';

/** @typedef {import('./generateCommand.js').Io} Io */

/**
 * Progress of one generation on stderr: a line that updates in a terminal,
 * a line every tenth otherwise.
 * @param {Io} io
 * @returns {{ at: (fraction: number, message?: string) => void, end: () => void }}
 */
function progressLine(io) {
  const live = process.stderr.isTTY;
  let shown = 0;
  return {
    at(fraction, message) {
      const tenth = Number.isFinite(fraction) ? Math.floor(fraction * 10) : shown;
      if (live) process.stderr.write(`\r\x1b[Kgenerate: ${message || `${tenth * 10}%`}`);
      else if (tenth > shown && tenth < 10) io.err(`generate ${tenth * 10}%`);
      shown = Math.max(shown, tenth);
    },
    end() {
      if (live) process.stderr.write('\r\x1b[K');
    },
  };
}

/**
 * @param {string} name - `--standins` or a document
 * @param {Record<string, any>} values - The command's options
 * @param {Io} io
 * @returns {Promise<number>} Exit code: 0 every clip has its take (or
 *   nothing to do), 1 some are still stand-ins, 130 interrupted
 * @throws {DocumentError} When the document cannot be read
 */
export async function makeCommand(name, values, io) {
  const loaded = loadDocument(name, { media: values.media });
  const { errors } = byLevel(loaded.findings);
  for (const line of describe(errors)) io.err(line);
  if (errors.length)
    throw new DocumentError(`${loaded.file} cannot be used: ${errors.length} error(s) above`);
  if (!loaded.ungenerated.length) {
    const any = generatedClips(loaded.edl).length > 0;
    io.err(
      `${any ? 'every generated clip has its take' : 'no generated clip in this document'}: nothing to do`,
    );
    return 0;
  }
  // Loaded late: only now is it known that a generator will be asked.
  const { makeGenerated, planGenerated } = await import('../../src/api/generate/index.js');
  const roots = [
    loaded.dir,
    ...(values.media || []).map((/** @type {string} */ dir) => realpathSync(dir)),
  ];
  const allow = (/** @type {string} */ path) => {
    if (!existsSync(path))
      return /** @type {const} */ ({ ok: false, status: 404, error: 'File not found' });
    const inside = roots.some((root) => isInside(root, realpathSync(path)));
    const error = "outside the document's folder — allow its folder with --media <dir>";
    return inside
      ? /** @type {const} */ ({ ok: true, path })
      : /** @type {const} */ ({ ok: false, status: 403, error });
  };
  const stop = new AbortController();
  const interrupt = () => stop.abort();
  process.once('SIGINT', interrupt).once('SIGTERM', interrupt);
  const seen = new Set();
  let [standins, silent] = [0, 0];
  try {
    for (const need of loaded.ungenerated) {
      const { generate, width, height, fps, seconds } = need;
      const same = canonicalJson({
        generate,
        width,
        height,
        fps,
        seconds: generate.kind === 'video' ? seconds : 0,
      });
      if (seen.has(same)) continue;
      seen.add(same);
      const words = String(generate.prompt || generate.text || '')
        .split('\n')[0]
        .slice(0, 50);
      const asked = { folder: loaded.dir, generate, width, height, fps, seconds, allow };
      const make = async (/** @type {boolean} */ standin) => {
        const progress = progressLine(io);
        const planned = await planGenerated({ ...asked, standin });
        const run = makeGenerated({ ...planned, signal: stop.signal, onProgress: progress.at });
        const made = await run.finally(progress.end);
        if (made.note) io.err(`“${words}”: ${made.note}`);
        io.out(made.file);
      };
      try {
        if (!values.standins) {
          io.err(`generating “${words}”`);
          await make(false);
          continue;
        }
      } catch (err) {
        if (stop.signal.aborted) throw err;
        io.err(`cannot generate “${words}”: ${err.message}`);
      }
      standins++;
      if (generate.kind === 'speech') silent++;
      if (need.card) await make(true);
    }
  } catch (err) {
    if (!stop.signal.aborted) throw new DocumentError(err.detail || err.message);
    io.err('generate cancelled');
    return 130;
  } finally {
    process.off('SIGINT', interrupt).off('SIGTERM', interrupt);
  }
  if (standins > silent)
    io.err(
      `${standins - silent} generated clip(s) show a stand-in card: nothing was generated for them`,
    );
  if (silent)
    io.err(`${silent} narration clip(s) are silent stand-ins: nothing was spoken for them`);
  return standins && !values.standins ? 1 : 0;
}
