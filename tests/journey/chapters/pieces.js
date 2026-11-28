/**
 * Two whole pieces: the example document that ships with NearEdit, opened
 * and played; and a piece the director builds from three lines of text,
 * with no media and no model.
 * @module tests/journey/chapters/pieces
 */

import { readFileSync } from 'node:fs';

export const title = 'The example document, and a piece by the director';

const EXAMPLE = new URL(
  '../../../examples/made-from-nothing/made-from-nothing.json',
  import.meta.url,
);

/** Runs in the page: play for three seconds and count. */
async function playThree() {
  const transport = await import('/utils/playback/transport.js');
  transport.play();
  let frames = 0;
  const from = transport.getPosition();
  const start = performance.now();
  await new Promise((done) => {
    const tick = () => {
      frames++;
      if (performance.now() - start < 3000) requestAnimationFrame(tick);
      else done(null);
    };
    requestAnimationFrame(tick);
  });
  const advanced = transport.getPosition() - from;
  transport.pause();
  return { frames: frames / 3, advanced };
}

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function pieces(j) {
  const { page, check, sleep } = j;
  const example = JSON.parse(readFileSync(EXAMPLE, 'utf8'));
  const count = example.tracks.flatMap((t) => t.clips).length;
  const length = example.tracks
    .flatMap((t) => t.clips)
    .reduce((m, c) => Math.max(m, c.timelineEnd), 0);
  const put = await j.send('PUT', j.edlPath, example);
  check('the server accepts the example document', put.ok, String(put.status));
  await j.openEditor();
  check(`the example opens with its ${count} clips`, (await j.clips()).length === count);
  let lit = 0;
  const moments = [0.1, 0.3, 0.5, 0.7, 0.9].map((part) => part * length);
  for (const t of moments) {
    await j.seek(t);
    if ((await j.preview()).lit > 0.2) lit++;
  }
  check('every scene of the example draws in the preview', lit === 5, `${lit}/5`);
  await j.seek(length * 0.7);
  await j.shot('03-example-in-editor');
  await j.seek(length * 0.42);
  const played = await page.evaluate(playThree);
  check(
    'the particle scene plays in real time',
    played.advanced > 2.6 && played.advanced < 3.4,
    `${played.frames.toFixed(0)} callbacks/s, playhead advanced ${played.advanced.toFixed(2)} s in 3 s`,
  );

  // The director builds a piece from a brief
  await j.startOver();
  await j.tab('director');
  await page.waitForSelector('[data-id="motion_piece"]');
  await page.locator('[data-id="motion_piece"]').click();
  const brief = 'Made by the director | from three lines of text\nNo footage needed\nThank you';
  await page.locator('textarea[name="prompt"]').fill(brief);
  await page.locator('select[name="theme"]').selectOption('sunrise');
  await page.locator('.director-panel-run .btn').click();
  const confirm = page.getByRole('button', { name: 'Replace timeline' });
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await page.waitForSelector('.director-panel-done', { timeout: 60000 });
  await sleep(600);
  const piece = await j.clips();
  const kind = (c) =>
    c.generator?.type ? 'generator' : c.text?.content ? 'title' : c.music ? 'music' : '?';
  const kinds = [...new Set(piece.map(kind))].sort().join(',');
  const valid = await j.app((m) => m.edl.validateEdl(m.session.getDoc()).valid);
  check(
    'Motion piece puts a valid piece of generators and titles on the timeline',
    piece.length >= 6 && kinds.includes('generator') && kinds.includes('title') && valid,
    `${piece.length} clips: ${kinds}`,
  );
  const seconds = await j.app((m) => m.edl.timelineDuration(m.session.getDoc()));
  let drawn = 0;
  const hashes = new Set();
  for (const t of [seconds * 0.15, seconds * 0.5, seconds * 0.85]) {
    await j.seek(t);
    const preview = await j.preview();
    if (preview.lit > 0.5) drawn++;
    hashes.add(preview.hash);
  }
  check(
    'the piece draws and changes over time',
    drawn === 3 && hashes.size === 3,
    `${seconds.toFixed(1)} s`,
  );
  await j.seek(seconds * 0.15);
  await j.shot('04-director-piece');
  const left = await j.app((m) => {
    m.session.undo();
    return m.session.getDoc().tracks.flatMap((t) => t.clips).length;
  });
  check('one undo takes the whole piece away', left === 0);
  await j.app((m) => m.session.redo());
}
