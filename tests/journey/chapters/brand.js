/**
 * Brand, captions and the person cutout in one editor: a lower third from
 * the kit, the narrated clip with its words on screen, and — on a server
 * without the matte model — a cutout switch that explains itself.
 * @module tests/journey/chapters/brand
 */

export const title = 'A lower third, captions from the transcript, the cutout without its model';

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function brand(j) {
  const { page, check, sleep } = j;
  await j.startOver();
  await j.tab('create');
  await j.section('brand');
  await page.waitForSelector('brand-create .create-panel-tile', { timeout: 15000 });
  const tiles = await page
    .locator('brand-create .create-panel-tile')
    .evaluateAll((els) => els.map((el) => el.dataset.element));
  check(
    'Create ▸ Brand shows the kit’s elements',
    tiles.length >= 9 && tiles.includes('lower-third') && tiles.includes('stinger'),
    tiles.join(' '),
  );
  await page.click('brand-create .create-panel-tile[data-element="lower-third"]');
  await sleep(600);
  let elements = (await j.clips()).filter((c) => c.element);
  const picked = (await j.selected()).some((c) => c.clipId === elements[0]?.clipId);
  check('one click adds a lower third as one clip, selected', elements.length === 1 && picked);
  await page.keyboard.type('Ada Lovelace');
  await page.keyboard.press('Tab');
  await sleep(500);
  elements = (await j.clips()).filter((c) => c.element);
  const slots = elements[0]?.element.slots;
  check('typing fills its first slot', slots?.name === 'Ada Lovelace', JSON.stringify(slots));
  await j.shot('40-brand-lower-third');

  // Footage that speaks: the test project's talk.mp4 has a transcript beside it.
  const talk = j.stage.project.talk;
  const end = (await j.clips()).reduce((max, c) => Math.max(max, c.timelineEnd), 0);
  await j.app(
    (m, a) =>
      m.session.edit((d) =>
        m.edl.insertMedia(
          d,
          { filePath: a.talk, filename: 'talk.mp4', type: 'video', duration: 8, hasAudio: true },
          { time: a.end },
        ),
      ),
    { talk, end },
  );
  const pair = (await j.clips()).filter((c) => c.sourceFile === talk);
  const picture = pair.find((c) => /Video/.test(c.track));
  const sound = pair.find((c) => c !== picture);
  await j.app((m, ids) => m.view.setSelection(ids, { expand: false }), [picture.clipId]);
  await j.tab('inspector');
  await page.waitForSelector('captions-inspector input[type=checkbox]', { timeout: 15000 });
  await page.click('captions-inspector input[type=checkbox]');
  await sleep(800);
  const said = (await j.clips()).find((c) => c.clipId === sound.clipId);
  const line = (await page.locator('captions-inspector').innerText()).replace(/\n/g, ' | ');
  check(
    'Inspector ▸ Captions switches them on for the voice and says how many words',
    said.captions?.on === true && /\d+ words/.test(line),
    line.slice(0, 120),
  );
  await j.seek(end + 1.2);
  await sleep(1200); // the footage's frame and the words arrive after the seek
  const withWords = await j.preview();
  await j.app((m, ids) => m.session.edit((d) => m.edl.setCaptions(d, ids, false)), [sound.clipId]);
  await sleep(700);
  const without = await j.preview();
  await j.app((m) => m.session.undo());
  await sleep(700);
  check(
    'the preview shows the words, and loses them when captions are switched off',
    withWords.hash !== without.hash && (await j.preview()).hash === withWords.hash,
  );
  await j.shot('41-captions-on');

  // Cut out person: this server has no matte model, so the switch must explain itself.
  const cutout = page.locator('cutout-inspector');
  await cutout.waitFor({ timeout: 15000 });
  const status = await j.api('/cutout/status');
  if (status.available) {
    console.log(
      '       this machine has the matte model: the "what is missing" checks are skipped',
    );
    return;
  }
  const missing = await cutout
    .locator('.cutout-inspector-missing')
    .innerText()
    .catch(() => '');
  check(
    'Cut out person says what is missing and how to get it',
    /npm run install-cutout/.test(missing),
    missing.replace(/\n/g, ' | ').slice(0, 160),
  );
  await cutout.locator('input[role=switch]').check();
  await sleep(900);
  const me = (await j.clips()).find((c) => c.clipId === picture.clipId);
  const jobs = (await j.api(`/jobs?projectId=${j.pid}`)).data.filter(
    (job) => job.type === 'cutout',
  );
  check(
    'switched on without a model: the clip keeps its picture and no job is started',
    me.cutout?.on === true && !me.cutout.made && jobs.length === 0,
    `${jobs.length} cutout jobs`,
  );
  await page.locator('.app-editor-bar-export').click();
  await page.waitForSelector('export-dialog [role="dialog"]');
  const again = page.locator('export-dialog').getByText('Export again');
  await again.click({ timeout: 5000 }).catch(() => {});
  const subtitles = 'export-options input[name="subtitles"]';
  await page.waitForSelector(subtitles, { timeout: 15000 }).catch(() => {});
  await sleep(1200);
  const offered = await page.locator(subtitles).evaluateAll((inputs) => inputs.map((i) => i.value));
  const note = await page
    .locator('.export-dialog-cutout')
    .innerText()
    .catch(() => '');
  check(
    'the export dialog offers a subtitle file and names the clip waiting for its cutout',
    offered.includes('srt') && offered.includes('vtt') && /waiting for its cutout/.test(note),
    `${offered.join(', ')} · ${note.replace(/\n/g, ' | ').slice(0, 90)}`,
  );
  await j.shot('42-export-with-captions-and-cutout');
  await page.keyboard.press('Escape');
}
