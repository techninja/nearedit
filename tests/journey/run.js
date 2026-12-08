#!/usr/bin/env node

/**
 * The journey: one pass through the real editor in a real browser, on a
 * server and a project made for the occasion — what a person does, in
 * the order they would do it, with a check after every step. It is not
 * part of `npm test` (it takes minutes, and needs FFmpeg and Chromium).
 *
 *   node tests/journey/run.js [chapter …] [--keep <folder>]
 *
 * See tests/journey/README.md.
 * @module tests/journey/run
 */

import { openJourney } from './kit.js';
import { openStage } from './stage.js';

/** The chapters, in order. Later ones may build on what earlier ones left. */
const CHAPTERS = [
  ...['made', 'animate', 'exported', 'pieces', 'webClip', 'music', 'brand'],
  ...['themes', 'owed', 'generated'],
];

const args = process.argv.slice(2);
const keep = args.includes('--keep') ? args[args.indexOf('--keep') + 1] : '';
const asked = args.filter((arg, i) => !arg.startsWith('--') && args[i - 1] !== '--keep');
const unknown = asked.filter((name) => !CHAPTERS.includes(name));
if (unknown.length) {
  console.error(`No chapter called ${unknown.join(', ')}. There are: ${CHAPTERS.join(', ')}`);
  process.exit(2);
}

const stage = await openStage({ folder: keep });
let failed = 0;
try {
  const j = await openJourney(stage);
  for (const name of asked.length ? asked : CHAPTERS) {
    const chapter = await import(`./chapters/${name}.js`);
    console.log(`\n${chapter.title}`);
    try {
      await chapter.default(j);
    } catch (error) {
      j.check(`the chapter “${name}” ran to its end`, false, String(error?.message || error));
      await j.shot(`failed-${name}`).catch(() => {});
    }
  }
  j.check(
    'no console or page errors during the whole journey',
    j.errors.length === 0,
    j.errors.slice(0, 4).join(' | '),
  );
  await j.browser.close();
  failed = j.results.filter((result) => !result.ok).length;
  console.log(`\n${j.results.length - failed}/${j.results.length} checks passed`);
  if (keep) console.log(`Screenshots, downloads and the server's log are in ${stage.dir}`);
} finally {
  await stage.close();
}
process.exit(failed ? 1 : 0);
