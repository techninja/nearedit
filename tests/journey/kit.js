/**
 * What every chapter of the journey works with: a browser on the editor,
 * the app's own modules reached from inside the page, and a few ways of
 * asking "what is on the timeline" and "what does the preview show".
 * Not a test file itself.
 * @module tests/journey/kit
 */

import { createRequire } from 'node:module';
import { join } from 'node:path';

const EMPTY = { version: 3, fps: 30, resolution: '1920x1080', tracks: [] };
const LAUNCH = ['--autoplay-policy=no-user-gesture-required'];

/** Runs in the page: how bright and how varied the preview canvas is. */
function readPreview() {
  const canvas = document.querySelector('video-preview canvas');
  const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  let hash = 0;
  let lit = 0;
  for (let i = 0; i < data.length; i += 4) {
    const v = data[i] + data[i + 1] + data[i + 2];
    sum += v;
    if (v > 60) lit++;
    hash = (hash * 31 + v) | 0;
  }
  const pixels = data.length / 4;
  return { mean: sum / pixels / 3, lit: lit / pixels, hash };
}

/** Runs in the page: call `src` with the app's modules. */
async function withModules({ src, arg }) {
  const m = {
    session: await import('/utils/editor/session.js'),
    view: await import('/utils/editor/view.js'),
    edl: await import('/utils/edl/index.js'),
    transport: await import('/utils/playback/transport.js'),
  };
  return await new Function('m', 'arg', `return (${src})(m, arg)`)(m, arg);
}

/**
 * Open a browser on the stage's server and make the journey's tools.
 * @param {any} stage - What `openStage` returned
 * @returns {Promise<any>} The journey: see the properties set below
 */
export async function openJourney(stage) {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const executablePath = process.env.CHROMIUM_PATH || undefined;
  const browser = await chromium.launch({ executablePath, args: LAUNCH });
  const viewport = { width: 1440, height: 900 };
  const context = await browser.newContext({
    viewport,
    colorScheme: 'dark',
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const j = { stage, browser, page, state: {}, results: [], errors: [] };
  page.on('pageerror', (error) => j.errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') j.errors.push(`console: ${message.text().slice(0, 240)}`);
  });

  j.sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  j.check = (name, ok, detail = '') => {
    j.results.push({ name, ok: Boolean(ok), detail });
    console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? `  — ${detail}` : ''}`);
  };
  /** Wait until a function run in the page answers true. */
  j.until = async (probe, timeout, what) => {
    const started = Date.now();
    while (!(await page.evaluate(probe))) {
      if (Date.now() - started > timeout) throw new Error(`${what} (waited ${timeout / 1000} s)`);
      await j.sleep(300);
    }
  };
  j.api = async (path) => (await fetch(`${stage.base}/api${path}`)).json();
  j.send = (method, path, body) =>
    fetch(`${stage.base}/api${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  let projects = (await j.api('/projects')).data;
  if (!projects.length) {
    await j.send('POST', '/projects', { name: 'Made here', path: stage.project.folder });
    projects = (await j.api('/projects')).data;
  }
  const project = await j.api(`/projects/${projects[0].id}`);
  j.pid = project.id;
  j.aid = project.adaptations[0].id;
  j.edlPath = `/projects/${j.pid}/edl/${j.aid}`;

  j.app = (fn, arg) => page.evaluate(withModules, { src: fn.toString(), arg });
  j.doc = () => j.app((m) => m.session.getDoc());
  j.clips = async () =>
    (await j.doc()).tracks.flatMap((t) => t.clips.map((c) => ({ ...c, track: t.name })));
  j.selected = async () => {
    const ids = await j.app((m) => m.view.getSelection());
    return (await j.clips()).filter((c) => ids.includes(c.clipId));
  };
  j.select = (ids) => j.app((m, list) => m.view.setSelection(list), ids);
  j.seek = async (t) => {
    await j.app((m, time) => m.transport.seek(time), t);
    await j.sleep(350);
  };
  j.preview = () => page.evaluate(readPreview);
  j.shot = (name) => page.screenshot({ path: join(stage.shots, `${name}.png`) });
  j.openEditor = async () => {
    await page.goto(`${stage.base}/editor/${j.pid}/${j.aid}`);
    await page.waitForSelector('.editor-view');
    const unveiled = () => !document.querySelector('.editor-view-veil');
    await page.waitForFunction(unveiled, null, { timeout: 20000 });
    await j.sleep(400);
  };
  /** Leave the editor (so it saves and lets go), empty the timeline, come back. */
  j.startOver = async () => {
    await j.sleep(1500);
    await page.goto('about:blank');
    await j.send('PUT', j.edlPath, EMPTY);
    await j.openEditor();
  };
  j.tab = (id) => page.click(`.editor-view-tabs [data-tab="${id}"]`);
  j.section = (id) => page.click(`.create-panel-sections [data-section="${id}"]`);
  j.num = (name) => page.locator(`clip-inspector field-number[name="${name}"] input.field-num`);
  /** Undo everything, count the steps, redo everything. */
  j.undoSteps = () =>
    j.app((m) => {
      let n = 0;
      while (m.session.undo()) n++;
      for (let i = 0; i < n; i++) m.session.redo();
      return n;
    });
  j.saved = () => {
    const done = () => /Saved/.test(document.querySelector('app-editor-bar')?.textContent || '');
    return page.waitForFunction(done, null, { timeout: 15000 }).catch(() => {});
  };
  return j;
}
