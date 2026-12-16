/**
 * Generated clips, against the stand-in generator the stage starts: a
 * picture described in words is generated at once, a second take is kept
 * beside the first, a changed description is "out of date" until asked
 * again — and a script becomes narration clips that stand in, with their
 * words, until something here can speak.
 * @module tests/journey/chapters/generated
 */

export const title = 'A generated picture with two takes, and a script as narration';

const SCRIPT =
  'Every edit starts with a cut.\n\n' +
  'The second paragraph says a little more, so that it is longer.\n\n' +
  'And a third one ends it.';

/** @param {any} j - The journey (tests/journey/kit.js) */
export default async function generated(j) {
  const { page, check, sleep } = j;
  await j.startOver();
  const made = async () => (await j.clips()).filter((c) => c.generate);
  const read = (selector) =>
    page
      .textContent(selector, { timeout: 3000 })
      .then((text) => text.replace(/\s+/g, ' ').trim())
      .catch(() => '');
  const line = () => read('generate-inspector .generate-inspector-text');
  const until = async (pattern, ms = 30000) => {
    for (let waited = 0; waited < ms; waited += 200) {
      if (pattern.test(await line())) break;
      await sleep(200);
    }
    return line();
  };

  await j.tab('create');
  await page.click('.create-panel-sections [data-section="generate"]');
  const listed = () => document.querySelectorAll('generate-connected li[data-id]').length > 0;
  await page.waitForFunction(listed, null, { timeout: 20000 });
  await sleep(300);
  const connected = await read('generate-connected');
  check(
    'Create ▸ Generate says what is connected: here, the stand-in generator',
    /ComfyUI makes pictures/.test(connected) &&
      (await read('.generate-create-add')) === 'Generate picture',
    connected.slice(0, 100),
  );
  await page.fill('generate-create textarea', 'a red fox in fresh snow, morning light');
  await page.click('generate-create .generate-create-add');
  await sleep(600);
  await j.tab('inspector');
  await page.locator('generate-inspector').scrollIntoViewIfNeeded();
  const during = await until(/Generating — \d+ %|^Ready/);
  check('the inspector follows the generation', /Generating — \d+ %|^Ready/.test(during), during);
  check('and says when it is ready', /^Ready/.test(await until(/^Ready/)), await line());
  await sleep(500);
  let [fox] = await made();
  const take = fox.generate.takes[0];
  check(
    'the take is attached to the clip, with a credit that says it was generated',
    fox.generate.takes.length === 1 && !take.standIn && fox.credit?.provider === 'generated',
    JSON.stringify(fox.credit),
  );
  await j.seek(1);
  check('the generated picture shows in the preview', (await j.preview()).lit > 0.5);
  const before = await j.undoSteps();
  await j.select([fox.clipId]); // counting the steps undid and redid everything: select it again
  await page.locator('generate-inspector .generate-inspector-another').waitFor({ timeout: 10000 });

  await page.click('generate-inspector .generate-inspector-another');
  const second = await until(/^Ready — take 2 of 2/);
  [fox] = await made();
  const seeds = fox.generate.takes.map((one) => one.seed);
  check(
    'Another take keeps the first and plays the second',
    /take 2 of 2/.test(second) && seeds.length === 2 && seeds[0] !== seeds[1],
    second,
  );
  await page.fill('generate-inspector textarea', 'a red fox in fresh snow, at night');
  await page.locator('generate-inspector textarea').blur();
  const stale = await until(/Out of date/);
  [fox] = await made();
  check(
    'a changed description is out of date, and nothing regenerates by itself',
    /Out of date — the prompt changed/.test(stale) && fox.generate.takes.length === 2,
    stale,
  );
  const after = await j.undoSteps();
  check('takes arrive without becoming undo steps', after <= before + 2, `${before} → ${after}`);
  await j.shot('60-generated-out-of-date');

  // Narration: a script of three paragraphs
  await j.tab('create');
  await page.click('generate-create [data-kind="speech"]');
  await page.fill('generate-create textarea', SCRIPT);
  await sleep(300);
  await page.click('generate-create .generate-create-add');
  await sleep(1500);
  const spoken = (await made()).filter((c) => c.generate.kind === 'speech');
  const endToEnd = spoken.every(
    (c, i) => i === 0 || Math.abs(c.timelineStart - spoken[i - 1].timelineEnd) < 0.05,
  );
  check(
    'a script becomes one narration clip a paragraph, end to end, captions on',
    spoken.length === 3 && endToEnd && spoken.every((c) => c.captions?.on),
    spoken.map((c) => `${c.timelineStart.toFixed(2)}–${c.timelineEnd.toFixed(2)}`).join(' '),
  );
  const status = await j.api('/speech/status');
  if (status.available) {
    console.log('       a speech engine is set up here: the stand-in checks are skipped');
    return;
  }
  check(
    'with nothing here that can speak, each is a stand-in that says so',
    spoken.every((c) => c.generate.takes[0]?.standIn),
    await read('.generate-create-cannot'),
  );
  await j.select([spoken[1].clipId]);
  await j.tab('transcript');
  await sleep(1200);
  const words = (await page.locator('transcript-paragraph').allInnerTexts()).join(' ');
  const named = await read('transcript-toolbar option:checked');
  check(
    'the transcript panel already shows the script, under the clip’s own name',
    /says\s*a\s*little\s*more/.test(words) && /Selection: The second paragraph/.test(named),
    `${named} · ${words.replace(/\s+/g, ' ').slice(0, 70)}`,
  );
  await j.shot('61-narration-stand-ins');
}
