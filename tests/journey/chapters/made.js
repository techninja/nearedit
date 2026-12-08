/**
 * A piece made in the editor from no media at all: generators, particles,
 * a title, effects. Leaves `state.gradientId` and `state.titleId`.
 * @module tests/journey/chapters/made
 */

export const title = 'Made in the editor, from nothing';

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function made(j) {
  const { page, check, sleep } = j;
  await j.send('PUT', j.edlPath, { version: 3, fps: 30, resolution: '1920x1080', tracks: [] });
  await j.openEditor();
  const labels = await page
    .locator('.editor-view-tabs [data-tab]')
    .evaluateAll((els) =>
      els.map((el) => ({ text: el.textContent.trim(), cut: el.scrollWidth > el.clientWidth + 1 })),
    );
  check(
    'the dock shows its tabs, none cut off',
    labels.length >= 5 && labels.every((label) => !label.cut),
    labels.map((label) => label.text).join(' '),
  );
  check('an empty timeline previews black', (await j.preview()).lit === 0);

  // Generators from the Create tab
  await j.tab('create');
  await page.waitForSelector('.create-panel-tile');
  await page.click('.create-panel-tile[data-key="gradient"]');
  await sleep(400);
  let all = await j.clips();
  check(
    'Gradient tile adds a generator clip at the cursor',
    all.length === 1 && all[0].generator.type === 'gradient' && all[0].timelineStart === 0,
    `${all[0]?.track} ${all[0]?.timelineStart}-${all[0]?.timelineEnd}`,
  );
  const gradientId = all[0].clipId;
  await j.seek(1);
  check('the gradient fills the preview', (await j.preview()).lit > 0.95);
  await page.locator('.create-panel-tile[data-key="particles:snow"]').scrollIntoViewIfNeeded();
  await page.click('.create-panel-tile[data-key="particles:snow"]');
  await sleep(500);
  all = await j.clips();
  const snow = all.find((c) => c.generator.type === 'particles');
  const row = async (id) =>
    (await j.doc()).tracks.findIndex((t) => t.clips.some((c) => c.clipId === id));
  check(
    'Snow preset adds a particle clip in front of the gradient',
    Boolean(snow) && (await row(snow.clipId)) < (await row(gradientId)),
  );
  const withSnow = await j.preview();
  await j.seek(2.5);
  check('the particles move', (await j.preview()).hash !== withSnow.hash);

  // Text from the Create tab, edited in the inspector
  await j.seek(0);
  await j.section('text');
  await page.click('.create-panel-tile[data-kind="text"][data-key="title"]');
  await sleep(400);
  let text = (await j.selected())[0];
  check('Title style adds a title clip and selects it', Boolean(text?.text.content));
  await j.tab('inspector');
  await page.waitForSelector('clip-inspector textarea');
  await page.locator('clip-inspector textarea').first().fill('Made in the editor');
  await page.locator('clip-inspector textarea').first().blur();
  await sleep(400);
  text = (await j.selected())[0];
  check('typing in the inspector changes the text', text.text.content === 'Made in the editor');
  await j.seek(2);
  const plain = await j.preview();

  // Effects: one on the title, a look on the gradient
  await j.tab('create');
  await j.section('effects');
  await page.locator('.effect-catalog-item[data-key="glow"]').scrollIntoViewIfNeeded();
  await page.click('.effect-catalog-item[data-key="glow"]');
  await sleep(500);
  text = (await j.selected())[0];
  check(
    'Glow is added to the selected title',
    text.effects.length === 1 && text.effects[0].type === 'glow',
  );
  check('the glow shows in the preview', (await j.preview()).hash !== plain.hash);
  await j.select([gradientId]);
  await sleep(200);
  const before = await j.undoSteps();
  await j.select([gradientId]);
  await sleep(200);
  await page.locator('.effect-catalog-item[data-key="chain:cinematic"]').scrollIntoViewIfNeeded();
  await page.click('.effect-catalog-item[data-key="chain:cinematic"]');
  await sleep(500);
  const graded = (await j.clips()).find((c) => c.clipId === gradientId);
  const after = await j.undoSteps();
  check(
    'the Cinematic look adds its effects as one undo step',
    graded.effects.length >= 3 && after === before + 1,
    `${graded.effects.map((e) => e.type).join('+')}, steps ${before}→${after}`,
  );
  Object.assign(j.state, { gradientId, titleId: text.clipId });
}
