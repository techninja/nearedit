/**
 * Keyframes on the title made by the chapter before: the diamond, a value
 * at a later time, stepping between keys, dragging on the preview — then
 * undo to nothing and back. Needs `state.titleId`.
 * @module tests/journey/chapters/animate
 */

export const title = 'Keyframes, the preview’s handles, undo and redo';

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function animate(j) {
  const { page, check, sleep } = j;
  const find = async () => (await j.clips()).find((c) => c.clipId === j.state.titleId);
  let text = await find();
  const start = text.timelineStart;
  await j.select([text.clipId]);
  await j.tab('inspector');
  await j.seek(start);
  const key = page.locator('keyframe-control[data-path="transform.x"]');
  await key.scrollIntoViewIfNeeded();
  await key.locator('.keyframe-control-key').click();
  await sleep(200);
  await j.seek(start + 2);
  await j.num('transform.x').fill('400');
  await j.num('transform.x').press('Enter');
  await sleep(300);
  text = await find();
  const keys = text.keyframes['transform.x'] || [];
  check(
    'the diamond and an edit at a later time make two keys',
    keys.length === 2 && keys[0].v === 0 && keys[1].v === 400,
    JSON.stringify(keys),
  );
  await j.seek(start + 1);
  const between = await j.num('transform.x').inputValue();
  check('the field shows the value in between', between === '200', between);
  const midway = await j.preview();
  await j.seek(start + 2);
  check('the preview follows the animation', (await j.preview()).hash !== midway.hash);
  await j.shot('01-made-in-editor');

  // Jump between keyframes from the keyboard
  await page.locator('timeline-stage canvas').click({ position: { x: 600, y: 300 } });
  await j.select([text.clipId]);
  await j.seek(0);
  const position = () => j.app((m) => m.transport.getPosition());
  await page.keyboard.press("'");
  await sleep(250);
  const first = await position();
  await page.keyboard.press("'");
  await sleep(250);
  const second = await position();
  const near = (/** @type {number} */ t) => Math.abs(t - (start + 2)) < 0.02;
  check("' steps to the next keyframe", near(first) || near(second), `${first} then ${second}`);

  // Move the layer on the preview itself
  await j.seek(start + 2);
  const box = await page
    .locator('preview-overlay .preview-overlay-box, preview-overlay [data-part="box"]')
    .first()
    .boundingBox()
    .catch(() => null);
  if (box) {
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 60, { steps: 6 });
    await page.mouse.up();
    await sleep(300);
  }
  const moved = await find();
  const yNow = moved.keyframes['transform.y']?.at(-1)?.v ?? moved.transform.y;
  check(
    'dragging the box on the preview moves the layer',
    Boolean(box) && yNow > 20,
    `box ${Boolean(box)}, y ${yNow}`,
  );

  // Undo everything, redo everything
  const final = JSON.stringify(await j.doc());
  const steps = await j.app((m) => {
    let n = 0;
    while (m.session.undo()) n++;
    return n;
  });
  const emptied = (await j.clips()).length;
  await j.app((m, n) => {
    for (let i = 0; i < n; i++) m.session.redo();
  }, steps);
  check(
    'undo goes back to the empty timeline and redo restores every step',
    emptied === 0 && JSON.stringify(await j.doc()) === final,
    `${steps} steps`,
  );
  const validity = await j.app((m) => m.edl.validateEdl(m.session.getDoc()));
  check('the document is valid', validity.valid, JSON.stringify(validity.problems?.slice(0, 2)));
}
