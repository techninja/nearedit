/**
 * The `generate` job: make the take of a request in its project's
 * `.nearedit/generate/` folder — or find it already there. Progress is
 * what the generator reports; cancelling stops the generator too and
 * leaves no file. One runs at a time (the `generate` lane).
 * Contract: docs/app-spec/GENERATE.md § Server.
 * @module api/generate/job
 */

import { makeGenerated } from './make.js';

/**
 * Worker of a `generate` job.
 * @param {import('./request.js').Planned} planned
 * @param {import('../lib/jobs.js').JobContext} ctx
 * @returns {Promise<import('#utils/generate/types.js').Made>}
 */
export async function runGenerate(planned, ctx) {
  let [shown, said] = [-1, ''];
  const made = await makeGenerated({
    ...planned,
    signal: ctx.signal,
    onProgress(fraction, message) {
      // A generator may have only words to say: the number then stays where it was.
      const percent = Number.isFinite(fraction) ? Math.min(99, Math.floor(fraction * 100)) : shown;
      const words = message && message !== said ? message : undefined;
      if (percent === shown && !words) return;
      shown = Math.max(shown, percent);
      said = message || said;
      ctx.progress(Math.max(0, shown), words);
    },
  });
  if (made.note) ctx.log(made.note);
  ctx.log(made.cached ? `Already made: ${made.file}` : `Made ${made.file} with ${made.backend}`);
  return made;
}
