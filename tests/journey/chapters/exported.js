/**
 * Autosave, reload, play, and an export through the dialog whose file is
 * compared with what the compositor draws for the saved document. Needs
 * the piece of the first two chapters on the timeline.
 * @module tests/journey/chapters/exported
 */

import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { renderFrame } from '../../../src/api/compose/index.js';

export const title = 'Autosave, reload, play, export — and the file against the compositor';

const PROBE = ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,nb_frames'];

/**
 * Export through the dialog and save the download.
 * @param {any} j - The journey
 * @param {string} name - The file name to ask for
 * @returns {Promise<string>} Where the file was saved
 */
export async function exportDraft(j, name) {
  const { page } = j;
  await page.locator('.app-editor-bar-export').click();
  await page.waitForSelector('export-dialog [role="dialog"]');
  // The dialog may still show an export made earlier in the journey.
  const again = page.locator('export-dialog').getByText('Export again');
  if (await again.isVisible().catch(() => false)) await again.click();
  await page.locator('export-options input[value="draft"]').check();
  await page.locator('export-options input[name="filename"]').fill(name);
  await j.sleep(500);
  await page.locator('.export-dialog-start').click();
  await page.waitForSelector('.export-dialog-done', { timeout: 240000 });
  const link = page.locator('export-dialog').getByRole('link', { name: 'Download' });
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  const file = join(j.stage.downloads, download.suggestedFilename());
  await download.saveAs(file);
  return file;
}

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function exported(j) {
  const { page, check, sleep } = j;
  await j.saved();
  await sleep(1500);
  const saved = await j.api(j.edlPath);
  const kinds = saved.tracks
    .flatMap((t) => t.clips)
    .map((c) => c.generator?.type || (c.text?.content ? 'title' : '?'))
    .sort()
    .join(',');
  check(
    'autosave stored the generator, particle and title clips (version 3)',
    saved.version === 3 && kinds === 'gradient,particles,title',
    kinds,
  );
  await j.openEditor();
  await j.seek(3);
  const back = (await j.clips()).length === 3 && (await j.preview()).lit > 0.95;
  check('after a reload the piece is back and drawn', back);

  await j.seek(0.5);
  await page.keyboard.press('Space');
  await sleep(1600);
  const playedTo = await j.app((m) => m.transport.getPosition());
  await page.keyboard.press('Space');
  check('Space plays the piece', playedTo > 1.4 && playedTo < 3, `${playedTo.toFixed(2)} s`);

  const file = await exportDraft(j, 'made here');
  const probe = JSON.parse(execFileSync('ffprobe', [...PROBE, '-of', 'json', file]).toString());
  const video = probe.streams.find((s) => s.codec_name === 'h264');
  const seconds = await j.app((m) => m.edl.timelineDuration(m.session.getDoc()));
  check(
    'the export is an H.264 file of the timeline length',
    Boolean(video) && video.width === 960 && Number(video.nb_frames) === Math.round(seconds * 30),
    `${JSON.stringify(video)} for ${seconds} s`,
  );
  const at = 3.0;
  const [width, height] = [960, 540];
  const raw = execFileSync(
    'ffmpeg',
    [
      ...['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1'],
      ...['-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
    ],
    { maxBuffer: 1 << 26 },
  );
  const canvas = await renderFrame(await j.api(j.edlPath), at, { width, height });
  const drawn = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  let difference = 0;
  for (let i = 0; i < raw.length; i += 4) {
    for (let c = 0; c < 3; c++) difference += Math.abs(raw[i + c] - drawn[i + c]);
  }
  difference /= (raw.length / 4) * 3;
  check(
    'a frame of the file matches what the compositor draws for the saved document',
    raw.length === width * height * 4 && difference < 6,
    `mean difference ${difference.toFixed(2)} of 255`,
  );
  await page.keyboard.press('Escape');
}
