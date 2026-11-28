/**
 * A sound effect from the Create tab, a credit written by hand in the
 * inspector, and an export that writes the credits file because the
 * timeline owes one.
 * @module tests/journey/chapters/owed
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const title = 'A sound effect, a credit written by hand, the credits file of an export';

/** Runs in the page: whether every music clip has its rendering. */
async function rendered() {
  const session = await import('/utils/editor/session.js');
  const music = await import('/utils/music/index.js');
  const clips = session
    .getDoc()
    .tracks.flatMap((t) => t.clips)
    .filter((c) => c.music?.song);
  return clips.length > 0 && clips.every((c) => c.sourceFile && !music.isStaleMusic(c));
}

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function owed(j) {
  const { page, check, sleep } = j;
  await j.startOver();
  await j.tab('create');
  await page.click('.create-panel-tile[data-key="gradient"]');
  await sleep(400);
  await page.click('create-panel [data-section="music"]');
  await page.waitForSelector('music-create .music-create-tile');
  const effect = page.locator('music-create .music-create-add[data-id="sfx:whoosh"]');
  await effect.scrollIntoViewIfNeeded();
  await effect.click();
  await j.until(rendered, 30000, 'the sound effect was not rendered');
  const sound = (await j.clips()).find((c) => c.music?.song);
  const length = sound.timelineEnd - sound.timelineStart;
  check(
    'a sound effect tile adds a short clip of sound, rendered by itself',
    sound.track.startsWith('Audio') && length > 0.1 && length < 5 && Boolean(sound.sourceFile),
    `${sound.track}, ${length.toFixed(2)} s`,
  );

  // A credit written by hand: licensed music, a friend's photograph — anything.
  await j.select([sound.clipId]);
  await j.tab('inspector');
  const credit = page.locator('credit-inspector details');
  await credit.waitFor({ timeout: 15000 });
  if (!(await credit.getAttribute('open'))) await credit.locator('summary').click();
  const write = async (name, value) => {
    const field = page.locator(`credit-inspector input[data-credit="${name}"]`);
    await field.fill(value);
    await field.press('Enter');
    await sleep(300);
  };
  await write('title', 'Whoosh');
  await write('creator', 'Ada Lovelace');
  await write('license', 'CC BY 4.0');
  const credited = (await j.clips()).find((c) => c.clipId === sound.clipId).credit;
  check(
    'Inspector ▸ Credit writes the credit onto the clip',
    credited?.title === 'Whoosh' &&
      credited?.creator === 'Ada Lovelace' &&
      /by/i.test(credited?.license),
    JSON.stringify(credited),
  );
  await j.saved();
  await sleep(800);

  await page.locator('.app-editor-bar-export').click();
  await page.waitForSelector('export-dialog [role="dialog"]');
  const again = page.locator('export-dialog').getByText('Export again');
  if (await again.isVisible().catch(() => false)) await again.click();
  const option = page.locator('stock-credits-option input[name="creditsFile"]');
  await option.waitFor({ timeout: 15000 });
  await sleep(600);
  const statement = await page.locator('stock-credits-option').innerText();
  check(
    'the export dialog switches the credits file on by itself and says what is owed',
    (await option.isChecked()) && /must be credited: Whoosh/.test(statement),
    statement.replace(/\n/g, ' | ').slice(0, 140),
  );
  await page.locator('export-options input[value="draft"]').check();
  await page.locator('export-options input[name="filename"]').fill('credited');
  await sleep(400);
  await page.locator('.export-dialog-start').click();
  await page.waitForSelector('.export-dialog-done', { timeout: 240000 });
  const link = page.locator('.export-dialog-credits-file a[download]');
  const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
  const file = join(j.stage.downloads, download.suggestedFilename());
  await download.saveAs(file);
  const text = readFileSync(file, 'utf8');
  check(
    'the finished export offers a credits file that names the work, its maker and the licence',
    /Whoosh/.test(text) && /Ada Lovelace/.test(text) && /CC BY 4\.0/.test(text),
    text.replace(/\n/g, ' | ').slice(0, 140),
  );
  await j.shot('51-export-with-credits');
  await page.keyboard.press('Escape');
}
