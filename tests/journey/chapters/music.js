/**
 * A music clip: a beat from the Create tab, changed in the music editor,
 * rendered by itself, and heard in the exported file — on the beat.
 * @module tests/journey/chapters/music
 */

import { execFileSync } from 'node:child_process';
import { exportDraft } from './exported.js';

export const title = 'A music clip: add a beat, change it, export with the music in it';

/** Runs in the page: whether the music clip has its rendering. */
async function rendered() {
  const session = await import('/utils/editor/session.js');
  const music = await import('/utils/music/index.js');
  const clip = session
    .getDoc()
    .tracks.flatMap((t) => t.clips)
    .find((c) => c.music?.song);
  return Boolean(clip && clip.sourceFile && !music.isStaleMusic(clip));
}

/**
 * How loud a stretch of a file's sound is.
 * @param {Buffer} pcm - Mono, 8 kHz, 16-bit
 * @param {number} from - Seconds
 * @param {number} to - Seconds
 * @returns {number} RMS, 0…1
 */
function rms(pcm, from, to) {
  let sum = 0;
  let n = 0;
  const end = Math.min(pcm.length - 1, Math.floor(to * 8000) * 2);
  for (let i = Math.floor(from * 8000) * 2; i < end; i += 2) {
    const v = pcm.readInt16LE(i) / 32768;
    sum += v * v;
    n++;
  }
  return n ? Math.sqrt(sum / n) : 0;
}

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function music(j) {
  const { page, check, sleep } = j;
  await j.startOver();
  await j.tab('create');
  await page.click('create-panel [data-section="music"]');
  await page.waitForSelector('music-create .music-create-tile');
  await page.click('music-create .music-create-add[data-id="beat:backbeat"]');
  const find = async () => (await j.clips()).find((c) => c.music?.song);
  const untilRendered = () => j.until(rendered, 30000, 'the music was not rendered');
  await untilRendered();
  let clip = await find();
  check(
    'a beat from the Create tab is a music clip on an audio track, rendered by itself',
    clip.track.startsWith('Audio') && /\.nearedit\/music\/[0-9a-f]{20}\.wav$/.test(clip.sourceFile),
    `${clip.track}, ${clip.sourceFile.split('/').pop()}`,
  );
  const before = await j.undoSteps();
  await j.select([clip.clipId]);
  await page.keyboard.press('Alt+m');
  await page.waitForSelector('music-editor .dialog', { timeout: 5000 });
  const cell = (drum, step) =>
    page.locator(`music-drum-grid [data-drum="${drum}"] [data-step="${step}"]`);
  const kick = clip.music.song.parts[0].lanes.kick;
  await cell('kick', 6).click();
  await cell('snare', 2).click();
  await sleep(300);
  clip = await find();
  const kickNow = clip.music.song.parts[0].lanes.kick;
  check('pressing steps in the grid changes the song', kickNow !== kick, `${kick} → ${kickNow}`);
  await page.click('music-topbar .music-topbar-play');
  await sleep(900);
  await j.shot('10-music-editor');
  await page.keyboard.press('Space');
  await page.locator('music-editor .dialog-footer .btn').last().click();
  await untilRendered();
  clip = await find();
  const after = await j.undoSteps();
  check(
    'undo counts the two edits and nothing for the renderings',
    after === before + 2,
    `${before} → ${after}`,
  );
  await untilRendered();
  await sleep(1200);
  await j.saved();

  const file = await exportDraft(j, 'music here');
  const pcm = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
    { maxBuffer: 1 << 26 },
  );
  const beat = 60 / clip.music.song.bpm;
  const on = rms(pcm, 0, 0.12);
  const off = rms(pcm, beat * 0.6, beat * 0.9);
  check(
    'the exported file has the music in it, on the beat',
    on > 0.05 && on > off * 1.5,
    `RMS on the first beat ${on.toFixed(3)}, between beats ${off.toFixed(3)}`,
  );
  await page.keyboard.press('Escape');
}
