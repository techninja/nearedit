// Stage 2a — what this Chromium can decode at all, straight from NearEdit's media route
// (GET /api/media/file — the URL the preview's <video> elements use, src/utils/playback/mediaUrl.js).
// For each clip: does it load, how long to the first frame, how long a seek takes, how many
// frames a 3 s play shows/drops, and what colour the frame has once drawn on a 2D canvas.
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const S = new URL('..', import.meta.url).pathname;
const B = 'http://127.0.0.1:6701';
const files = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await page.goto(B + '/');
console.log('chromium', browser.version(), '| gpu:', await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info');
  return gl ? (e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'webgl, renderer hidden') : 'no webgl';
}));
const types = ['video/mp4; codecs="avc1.640033"', 'video/mp4; codecs="avc1.6e0033"', 'video/mp4; codecs="hvc1.2.4.L153.B0"', 'video/mp4; codecs="hev1.1.6.L150.B0"',
  'video/mp4; codecs="av01.0.13M.10"', 'video/webm; codecs="vp09.02.51.10"', 'video/mp4; codecs="dvh1.08.07"'];
console.log('canPlayType:', JSON.stringify(await page.evaluate((types) => Object.fromEntries(types.map((t) => [t, document.createElement('video').canPlayType(t) || 'no'])), types)));
const out = {};
for (const rel of files) {
  const url = `/api/media/file?path=${encodeURIComponent(S + 'media/' + rel)}`;
  const r = await page.evaluate(async (url) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    const wait = (ev, ms) => new Promise((res) => { const t = setTimeout(() => res('timeout'), ms); v.addEventListener(ev, () => { clearTimeout(t); res(ev); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); res('error'); }, { once: true }); });
    const t0 = performance.now(); v.src = url; v.load();
    const first = await wait('loadeddata', 30000);
    const r = { first, loadMs: Math.round(performance.now() - t0) };
    if (first !== 'loadeddata') { r.error = v.error ? `${v.error.code}: ${v.error.message}` : 'no frame within 30 s'; return r; }
    Object.assign(r, { width: v.videoWidth, height: v.videoHeight, duration: v.duration });
    const c = document.createElement('canvas'); c.width = 480; c.height = Math.round(480 * v.videoHeight / v.videoWidth);
    const g = c.getContext('2d', { willReadFrequently: true });
    const seeks = [];
    for (const t of [v.duration * 0.5, v.duration * 0.25, v.duration * 0.8]) {
      const s0 = performance.now(); v.currentTime = t; const how = await wait('seeked', 30000); seeks.push(how === 'seeked' ? Math.round(performance.now() - s0) : how);
    }
    r.seekMs = seeks;
    v.currentTime = Math.min(2, v.duration * 0.4); await wait('seeked', 30000);
    g.drawImage(v, 0, 0, c.width, c.height);
    r.frame = c.toDataURL('image/png');
    v.currentTime = 0; await wait('seeked', 30000);
    const q0 = v.getVideoPlaybackQuality(); const p0 = performance.now(); const c0 = v.currentTime;
    await v.play().catch((e) => { r.playError = e.message; });
    await new Promise((res) => setTimeout(res, 3000));
    v.pause(); const q1 = v.getVideoPlaybackQuality();
    r.play = { wallMs: Math.round(performance.now() - p0), advanced: +(v.currentTime - c0).toFixed(2), shown: q1.totalVideoFrames - q0.totalVideoFrames - (q1.droppedVideoFrames - q0.droppedVideoFrames), dropped: q1.droppedVideoFrames - q0.droppedVideoFrames };
    v.removeAttribute('src'); v.load();
    return r;
  }, url);
  if (r.frame) { writeFileSync(`${S}pics/browser/decode_${rel.split('/').pop().replace(/\.[^.]+$/, '')}.png`, Buffer.from(r.frame.split(',')[1], 'base64')); delete r.frame; }
  out[rel] = r; console.log(rel.split('/').pop(), JSON.stringify(r));
}
let all = {}; try { all = JSON.parse(readFileSync(`${S}logs/stage2-decode.json`, 'utf8')); } catch { /* first run */ }
writeFileSync(`${S}logs/stage2-decode.json`, JSON.stringify({ ...all, ...out }, null, 1));
await browser.close();
