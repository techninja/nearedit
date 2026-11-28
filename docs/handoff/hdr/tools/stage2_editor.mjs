// Stage 2b — the clip in the real editor (Chromium, Playwright): what the preview shows,
// how long a scrub takes, whether the frame is the right one (barcode of the test pattern),
// how smoothly it plays. Usage: node stage2_editor.mjs <scenario> ; scenarios below.
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = new URL('..', import.meta.url).pathname;
const B = 'http://127.0.0.1:6701';
const OUT = `${S}pics/browser/`;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (method, p, body) => { const r = await fetch(B + '/api' + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
const project = JSON.parse(readFileSync(`${S}data/project.json`, 'utf8'));
const pid = project.id;
const M = (rel) => `${S}media/${rel}`;

/** Timeline with one file at the start of a video track (and its sound on an audio track). */
function oneClip(rel, { resolution = '1920x1080', fps = 30, duration, audio = true, start = 0, sourceIn = 0 }) {
  const clip = { sourceFile: M(rel), sourceIn, sourceOut: sourceIn + duration, timelineStart: start, timelineEnd: start + duration };
  const tracks = [{ trackId: 'tv1', type: 'video', name: 'Video 1', clips: [{ clipId: 'v1', ...clip }] }];
  if (audio) tracks.push({ trackId: 'ta1', type: 'audio', name: 'Audio 1', clips: [{ clipId: 'a1', ...clip }] });
  return { version: 3, fps, resolution, tracks };
}
const SCENARIOS = {
  'h264-1080': { rel: 'gen/sdr8_1080p30_h264.mp4', duration: 5, srcFps: 30, pattern: [1920, 1080] },
  'proxy-720': { rel: 'derived/proxy/hdr10_2160p30_720p.mp4', duration: 8, srcFps: 30, pattern: [3840, 2160] },
  'proxy-1080': { rel: 'derived/proxy/hdr10_2160p30_1080p.mp4', duration: 8, srcFps: 30, pattern: [3840, 2160] },
  'h264-4k': { rel: 'gen/sdr8_2160p30_h264.mp4', duration: 8, srcFps: 30, pattern: [3840, 2160] },
  'hevc-hdr10-4k': { rel: 'gen/hdr10_2160p30.mp4', duration: 8, srcFps: 30, pattern: [3840, 2160] },
  'phone-hlg': { rel: 'gen/phone_hlg_vfr_rot90.mov', duration: 7.9, srcFps: 30 },
  'hevc-noaudio': { rel: 'real/jf-4k-hevc-hdr10/Test_Jellyfin_4K_HEVC_HDR10_40M.mp4', duration: 10, audio: false },
  'av1-hdr10-4k': { rel: 'real/jf-4k-av1-hdr10/Test_Jellyfin_4K_AV1_HDR10_40M.mp4', duration: 10, audio: false },
  'avc-4k60': { rel: 'real/jf-4k-avc-sdr/Test_Jellyfin_4K_AVC_40M.mp4', duration: 10, audio: false },
  'longgop-4k': { rel: 'gen/longgop_2160p30_h264.mp4', duration: 20, srcFps: 30, pattern: [3840, 2160] },
  'h264-4k-on-4k': { rel: 'gen/sdr8_2160p30_h264.mp4', duration: 8, srcFps: 30, pattern: [3840, 2160], resolution: '3840x2160' },
  'hi10-1080': { rel: 'gen/sdr10_1080p30_h264hi10.mp4', duration: 5, srcFps: 30, pattern: [1920, 1080] },
  '8k-h264': { rel: 'gen/sdr8_8k_4320p30_h264.mp4', duration: 2, srcFps: 30, pattern: [7680, 4320] },
};
const name = process.argv[2];
const sc = SCENARIOS[name];
if (!sc) { console.log('scenarios:', Object.keys(SCENARIOS).join(' ')); process.exit(2); }

const adaptations = (await api('GET', `/projects/${pid}`)).adaptations;
let ad = adaptations.find((a) => a.name === `s2-${name}`);
if (!ad) ad = await api('POST', `/projects/${pid}/adaptations`, { name: `s2-${name}`, aspectRatio: '16:9', resolution: sc.resolution || '1920x1080', fps: 30 });
const put = await api('PUT', `/projects/${pid}/edl/${ad.id}`, oneClip(sc.rel, sc));
if (!put.ok) { console.log('EDL refused:', JSON.stringify(put)); process.exit(1); }

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
const page = await ctx.newPage();
const messages = [];
page.on('pageerror', (e) => messages.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) messages.push(`${m.type()}: ${m.text().slice(0, 200)}`); });
const t0 = Date.now();
await page.goto(`${B}/editor/${pid}/${ad.id}`);
await page.waitForSelector('.editor-view');
await page.waitForFunction(() => !document.querySelector('.editor-view-veil'), null, { timeout: 30000 });
const openMs = Date.now() - t0;

/** In the page: read the preview canvas; with `pattern` decode the barcode of the test picture. */
const readPreview = (pattern) => page.evaluate((pattern) => {
  const c = document.querySelector('video-preview canvas');
  const g = c.getContext('2d');
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  let sum = 0, lit = 0, hash = 0;
  for (let i = 0; i < data.length; i += 16) { const v = data[i] + data[i + 1] + data[i + 2]; sum += v; if (v > 60) lit++; hash = (hash * 31 + v) | 0; }
  const out = { width, height, mean: +(sum / (data.length / 16) / 3).toFixed(1), lit: +(lit / (data.length / 16)).toFixed(3), hash };
  if (pattern) {
    const [W, H] = pattern; const m = Math.round(0.03 * Math.min(W, H)); const iw = W - 2 * m; const ih = H - 2 * m; const b = Math.floor(iw / 40);
    const k = Math.min(width / W, height / H); const ox = (width - W * k) / 2; const oy = (height - H * k) / 2;
    const y = Math.round(oy + (m + 0.95 * ih) * k);
    const lum = (i) => { const x = Math.round(ox + (m + (i + 0.45) * b) * k); const p = (y * width + x) * 4; return data[p] + data[p + 1] + data[p + 2]; };
    const white = lum(0), black = lum(1), mid = (white + black) / 2;
    let id = 0; for (let i = 0; i < 20; i++) id = id * 2 + (lum(i + 2) > mid ? 1 : 0);
    out.code = white - black > 90 ? id : null;
  }
  return out;
}, pattern || null);
const app = (fn, arg) => page.evaluate(async ({ src, arg }) => {
  const m = { transport: await import('/utils/playback/transport.js'), session: await import('/utils/editor/session.js') };
  return await (new Function('m', 'arg', `return (${src})(m, arg)`))(m, arg);
}, { src: fn.toString(), arg });
const slotInfo = () => page.evaluate(async () => {
  const { previewSurface } = await import('/components/organisms/video-preview/video-preview.js');
  const slots = previewSurface(document.querySelector('video-preview'))?.compositor.stats().slots || [];
  return slots.map((s) => ({ clip: s.clipId, failed: s.failed, stale: s.stale, readyState: s.el.readyState, seeking: s.el.seeking, paused: s.el.paused,
    videoWidth: s.el.videoWidth, videoHeight: s.el.videoHeight, currentTime: +s.el.currentTime.toFixed(3), error: s.el.error ? `${s.el.error.code}: ${s.el.error.message}` : '' }));
});
const savePreview = async (file) => writeFileSync(file, Buffer.from((await page.evaluate(() => document.querySelector('video-preview canvas').toDataURL('image/png'))).split(',')[1], 'base64'));

const result = { scenario: name, file: sc.rel, timeline: sc.resolution || '1920x1080', openMs, scrubs: [] };
await sleep(1500);
result.atOpen = await readPreview(sc.pattern);
// scrub: time until the preview has changed and holds still, and whether it is the right frame
const targets = [1.0, 3.5, 0.5, sc.duration * 0.8, sc.duration * 0.45, sc.duration - 1 / 30].map((t) => Math.round(t * 30) / 30);
for (const t of targets) {
  const before = (await readPreview()).hash;
  const s0 = Date.now();
  await app((m, t) => m.transport.seek(t), t);
  let last = null, stableSince = 0, changedAt = null, r = null;
  while (Date.now() - s0 < 25000) {
    r = await readPreview(sc.pattern);
    if (r.hash !== before && changedAt === null) changedAt = Date.now() - s0;
    if (r.hash === last) { if (Date.now() - stableSince > 600 && (changedAt !== null || Date.now() - s0 > 4000)) break; } else { last = r.hash; stableSince = Date.now(); }
    await sleep(40);
  }
  const expected = sc.srcFps ? Math.round(t * sc.srcFps) : null;
  result.scrubs.push({ t: +t.toFixed(3), msToNewPicture: changedAt, lit: r.lit, mean: r.mean, code: r.code ?? null, expected, right: sc.pattern ? r.code === expected : null });
}
await app((m) => m.transport.seek(2));
await sleep(sc.pattern ? 1500 : 8000);
await savePreview(`${OUT}editor_${name}_preview.png`);
await page.screenshot({ path: `${OUT}editor_${name}.png` });
result.slotsPaused = await slotInfo();
result.slots = await page.evaluate(async () => {
  const errs = [...document.querySelectorAll('.toast, app-toast, [role="alert"]')].map((e) => e.textContent.trim()).filter(Boolean);
  return { alerts: errs };
});
// play from 0: (a) how often the preview paints with nothing else going on (animation frames in
// 3 s), (b) every 200 ms for 5 s more: is there a picture, and how far behind the clock is it
await app((m) => m.transport.seek(0)); await sleep(1500);
const play = await page.evaluate(async ({ pattern, srcFps }) => {
  const transport = await import('/utils/playback/transport.js');
  const c = document.querySelector('video-preview canvas'); const g = c.getContext('2d', { willReadFrequently: true });
  const W = pattern ? pattern[0] : 0, H = pattern ? pattern[1] : 0;
  const codeOf = () => {
    const m = Math.round(0.03 * Math.min(W, H)), iw = W - 2 * m, ih = H - 2 * m, b = Math.floor(iw / 40);
    const k = Math.min(c.width / W, c.height / H), ox = (c.width - W * k) / 2, oy = (c.height - H * k) / 2;
    const y = Math.round(oy + (m + 0.95 * ih) * k);
    const row = g.getImageData(0, y, c.width, 1).data;
    const lum = (i) => { const x = Math.round(ox + (m + (i + 0.45) * b) * k) * 4; return row[x] + row[x + 1] + row[x + 2]; };
    const mid = (lum(0) + lum(1)) / 2; let id = 0; for (let i = 0; i < 20; i++) id = id * 2 + (lum(i + 2) > mid ? 1 : 0);
    return lum(0) - lum(1) > 90 ? id : null;
  };
  const litOf = () => { const d = g.getImageData(0, c.height >> 1, c.width, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 60) n++; return n / (d.length / 4); };
  const lineOf = () => { const d = g.getImageData(0, (c.height * 0.8) | 0, c.width, 1).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] + d[i + 2]) | 0; return h; };
  const { previewSurface } = await import('/components/organisms/video-preview/video-preview.js');
  const slotsNow = () => previewSurface(document.querySelector('video-preview'))?.compositor.stats().slots || [];
  let seeks = 0; const hooked = new Set();
  const hook = () => { for (const sl of slotsNow()) if (!hooked.has(sl.el)) { hooked.add(sl.el); sl.el.addEventListener('seeking', () => seeks++); } };
  hook();
  transport.play();
  let ticks = 0; const start = performance.now();
  await new Promise((res) => { const tick = () => { ticks++; if (performance.now() - start < 3000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
  const out = { animationFramesPerSecond: +(ticks / ((performance.now() - start) / 1000)).toFixed(1), samples: [] };
  for (let i = 0; i < 25; i++) {
    const pos = transport.getPosition();
    hook();
    const el = slotsNow().find((sl) => sl.clipId)?.el;
    const s = { t: +pos.toFixed(3), lit: +litOf().toFixed(2), line: lineOf(), rs: el ? el.readyState : -1, seeking: el ? el.seeking : null, lag: el ? +(pos - el.currentTime).toFixed(2) : null };
    if (pattern) { s.code = codeOf(); s.behindFrames = s.code === null ? null : +(pos * srcFps - s.code).toFixed(1); }
    out.samples.push(s);
    await new Promise((res) => setTimeout(res, 200));
  }
  transport.pause();
  out.blackSamples = out.samples.filter((s) => s.lit < 0.02).length;
  out.distinctPictures = new Set(out.samples.map((s) => s.line)).size;
  if (pattern) { const b = out.samples.map((s) => s.behindFrames).filter((v) => v !== null); out.readable = b.length; if (b.length) { out.behindMean = +(b.reduce((x, y) => x + y, 0) / b.length).toFixed(1); out.behindMax = Math.max(...b); out.behindMin = Math.min(...b); } }
  out.seeksWhilePlaying = seeks;
  out.samplesSeeking = out.samples.filter((s) => s.seeking).length;
  out.samplesNoFrame = out.samples.filter((s) => s.rs < 2).length;
  out.samples = out.samples.map((s) => `${s.t}:lit${s.lit}:rs${s.rs}${s.seeking ? ':seeking' : ''}:lag${s.lag}${pattern ? ':code' + s.code : ''}`).join(' ');
  return out;
}, { pattern: sc.pattern || null, srcFps: sc.srcFps || 0 });
result.play = play;
result.slotState = await page.evaluate(() => [...document.querySelectorAll('video')].length);
result.messages = [...new Set(messages)].slice(0, 12);
console.log(JSON.stringify(result, null, 1));
let all = {}; try { all = JSON.parse(readFileSync(`${S}logs/stage2-editor.json`, 'utf8')); } catch { /* first run */ }
all[name] = result; writeFileSync(`${S}logs/stage2-editor.json`, JSON.stringify(all, null, 1));
await browser.close();
