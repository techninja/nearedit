/**
 * A web clip: aim at things on a page, record the real page with the
 * recorder's own browser, zoom in on the click. Skips itself, saying so,
 * where no recorder browser is installed.
 * @module tests/journey/chapters/webClip
 */

import { execFileSync } from 'node:child_process';

export const title = 'A web clip: pick on the page, record it, zoom on the click';

/** Runs in the page: whether the web clip has its recording. */
async function recorded() {
  const session = await import('/utils/editor/session.js');
  const web = await import('/utils/web/index.js');
  const doc = session.getDoc();
  const clip = doc.tracks.flatMap((t) => t.clips).find((c) => c.web?.recipe?.url);
  return Boolean(clip && clip.sourceFile && !web.isStale(clip, doc.fps));
}

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function webClip(j) {
  const { page, check, sleep } = j;
  const status = await j.api('/web/status');
  if (!status.available) {
    console.log(`       skipped — the server cannot record web pages: ${status.reason}`);
    return;
  }
  await j.startOver();
  await j.tab('create');
  await page.click('create-panel [data-section="web"]');
  await page.fill('web-create input', `${j.stage.site.url.replace('http://', '')}/demo.html`);
  await page.click('web-create .web-create-add');
  await page.waitForSelector('web-editor .dialog');
  const mapReady = async () => {
    await page.waitForSelector('web-page-map .web-page-map-shot', { timeout: 30000 });
    const idle = () =>
      !document.querySelector('web-page-map[busy]') && !document.querySelector('.web-editor-busy');
    await page.waitForFunction(idle, null, { timeout: 30000 });
    await sleep(200);
  };
  await mapReady();
  const names = await page
    .locator('web-page-map .web-page-map-el')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  check(
    'the page view outlines what can be aimed at',
    names.length > 8 && names.some((n) => /Join the beta/.test(n)),
    `${names.length} elements`,
  );
  const pick = async (label, action) => {
    const el = page.locator(`web-page-map .web-page-map-el[aria-label="${label}"]`).first();
    await el.scrollIntoViewIfNeeded();
    await el.click();
    await page.waitForSelector('web-editor timeline-menu .menu');
    await page.locator('web-editor timeline-menu .menu-item', { hasText: action }).first().click();
    await mapReady();
  };
  const inputs = names.filter((n) => /^input/i.test(n));
  await pick(inputs.find((n) => /mail/i.test(n)) || inputs[0], 'Type into');
  await page.waitForSelector('web-step-form');
  await page.locator('web-step-form [data-name="text"]').fill('ada@example.com');
  await page.locator('web-step-form [data-name="text"]').press('Enter');
  await sleep(300);
  await mapReady();
  await pick(
    names.find((n) => /Join the beta/.test(n)),
    /^\s*Click\s*$/,
  );
  const find = async () => (await j.clips()).find((c) => c.web?.recipe?.url);
  let clip = await find();
  const steps = clip?.web.recipe.steps.map((step) => step.do).join(',');
  check('picking on the page writes the steps', steps === 'type,click', steps);
  await j.shot('05-web-editor');

  await page.locator('web-step-list .web-step-list-end').click();
  await page.click('web-record-bar .web-record-bar-go');
  await j.until(recorded, 180000, 'the recording did not arrive');
  clip = await find();
  const length = clip.timelineEnd - clip.timelineStart;
  check(
    'Record attaches a recording of the right length',
    /\.nearedit\/web\/[0-9a-f]{20}\.mp4$/.test(clip.sourceFile) &&
      Math.abs(clip.sourceOut - clip.sourceIn - length) < 1e-6,
    `${clip.sourceFile.split('/').pop()} ${length.toFixed(2)} s`,
  );
  const probe = JSON.parse(
    execFileSync('ffprobe', [
      ...['-v', 'error', '-show_entries', 'stream=codec_name,width,height,nb_frames'],
      ...['-of', 'json', clip.sourceFile],
    ]).toString(),
  ).streams[0];
  check(
    'the recording is real footage of the page',
    probe.codec_name === 'h264' && Number(probe.nb_frames) === Math.round(length * 30),
    JSON.stringify(probe),
  );
  await page.locator('web-editor .dialog-footer .btn', { hasText: 'Done' }).click();
  await sleep(400);
  await j.seek(clip.timelineEnd - 0.4);
  await sleep(1200);
  const shown = await j.preview();
  check('the recorded page shows in the preview', shown.lit > 0.8, `lit ${shown.lit.toFixed(2)}`);

  await j.select([clip.clipId]);
  await j.tab('inspector');
  await page.waitForSelector('web-inspector .web-inspector-status');
  await page.locator('web-inspector .btn', { hasText: 'Zoom in on clicks' }).click();
  await sleep(600);
  clip = await find();
  const zoom = (clip.keyframes['transform.scaleX'] || []).map((k) => k.v);
  check(
    'zoom is written as ordinary keyframes',
    zoom.length >= 3 && Math.max(...zoom) > 1.3,
    `${zoom.length} keys, up to ${Math.max(0, ...zoom).toFixed(2)}×`,
  );
  await j.shot('06-web-clip-zoomed');
  const none = await j.app((m) => {
    let n = 0;
    while (m.session.undo()) n++;
    const left = m.session.getDoc().tracks.flatMap((t) => t.clips).length;
    for (let i = 0; i < n; i++) m.session.redo();
    return left;
  });
  const again = await find();
  check('undo and redo cover the whole web clip', none === 0 && Boolean(again?.sourceFile));
}
