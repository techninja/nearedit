/**
 * Preview stream PoC timing test — Phase 1.
 * Starts a real server, sends 20 preview_seek messages at random times
 * across the test EDL, and asserts p95 seek-to-paint < 100 ms.
 *
 * Run standalone: node tests/preview-stream.test.js
 */

import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

// ── point config at the real data dir so the registry is found ──────────────
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
process.env.NEAREDIT_DATA_DIR ??= join(ROOT, 'data');
process.env.BROWSE_ROOTS ??= `${process.env.HOME}/Documents/Video Projects`;

// ── import server after env is set ──────────────────────────────────────────
const { start, stop } = await import('../src/server.js');

// ── known test project (registered in data/registry.json) ───────────────────
const PROJECT_ID    = '6cf366c0-a3f1-4281-aa9b-789c7c2f93a6';

// Skip when the project is not registered (CI, fresh clone)
{
  const { existsSync, readFileSync } = await import('node:fs');
  const reg = join(ROOT, 'data', 'registry.json');
  const registered = existsSync(reg) &&
    JSON.parse(readFileSync(reg, 'utf8')).some?.((p) => p.id === PROJECT_ID);
  if (!registered) {
    console.log('preview-stream: project not registered, skipping.');
    process.exit(0);
  }
}
const ADAPTATION_ID = 'c4544cda-2920-4907-a5f1-7540d2034ea9';
const TIMELINE_DURATION = 59.17;
const WIDTH = 960;
const HEIGHT = 540;
const N = 20;

// ── start server on a random port ────────────────────────────────────────────
const server = start(0);
await new Promise((resolve, reject) => {
  server.once('listening', resolve);
  server.once('error', reject);
});
const { port } = server.address();

// ── helpers ──────────────────────────────────────────────────────────────────
const parseMsg = (data) => {
  try { return JSON.parse(Buffer.isBuffer(data) ? data.toString() : data); } catch { return null; }
};

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.ceil((p / 100) * s.length) - 1];
};

const fmt = (n) => `${n.toFixed(1).padStart(7)} ms`;

// ── open WS, send preview_open, wait for preview_ready ───────────────────────
const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
ws.binaryType = 'nodebuffer';

/** Single shared dispatcher — avoids stacking multiple on('message') listeners */
let onText   = null; // (msg: object) => void
let onBinary = null; // (buf: Buffer) => void

ws.on('message', (data, isBinary) => {
  if (isBinary) {
    onBinary?.(data);
  } else {
    const msg = parseMsg(data);
    if (msg) onText?.(msg);
  }
});

await new Promise((resolve, reject) => {
  onText = (msg) => {
    if (msg.type === 'preview_ready') { onText = null; resolve(); }
    if (msg.type === 'preview_error') { onText = null; reject(new Error(msg.message)); }
  };
  ws.once('open', () => {
    ws.send(JSON.stringify({
      type: 'preview_open',
      projectId: PROJECT_ID,
      adaptationId: ADAPTATION_ID,
      width: WIDTH,
      height: HEIGHT,
    }));
  });
  ws.once('error', reject);
  setTimeout(() => reject(new Error('preview_ready timeout')), 10_000);
});

// ── send N seeks sequentially and record timing ───────────────────────────────
const { loadImage } = await import('@napi-rs/canvas');

const times = Array.from({ length: N }, () => Math.random() * TIMELINE_DURATION);

/** @type {{ t0: number, t1: number, t2: number, t3: number }[]} */
const samples = [];

let pendingT1 = null;

for (const time of times) {
  const t0 = performance.now();

  const result = await new Promise((resolve, reject) => {
    onText = (msg) => {
      if (msg.type === 'preview_frame') pendingT1 = performance.now();
    };
    onBinary = async (buf) => {
      const t2 = performance.now();
      const t1 = pendingT1 ?? t2;
      pendingT1 = null;
      onText = null;
      onBinary = null;
      await loadImage(buf);
      const t3 = performance.now();
      resolve({ t1, t2, t3 });
    };
    ws.send(JSON.stringify({ type: 'preview_seek', time }));
    setTimeout(() => reject(new Error(`seek timeout at t=${time.toFixed(2)}`)), 5_000);
  });

  samples.push({ t0, ...result });
}

ws.close();
await stop(server);

// ── compute and print timing table ───────────────────────────────────────────
const roundTrip   = samples.map(({ t0, t1 }) => t1 - t0);
const binaryGap   = samples.map(({ t1, t2 }) => t2 - t1);
const imageDecode = samples.map(({ t2, t3 }) => t3 - t2);
const total       = samples.map(({ t0, t3 }) => t3 - t0);

const row = (label, arr) =>
  console.log(`  ${label.padEnd(24)} median ${fmt(pct(arr, 50))}   p95 ${fmt(pct(arr, 95))}   max ${fmt(pct(arr, 100))}`);

console.log(`\nPreview stream PoC — ${N} seeks at ${WIDTH}×${HEIGHT}\n`);
console.log('  Interval                 median           p95             max');
console.log('  ' + '─'.repeat(67));
row('t1−t0  WS + render',    roundTrip);
row('t2−t1  binary arrival', binaryGap);
row('t3−t2  loadImage',      imageDecode);
row('t3−t0  total',          total);
console.log();

const p95Total = pct(total, 95);
console.log(`p95 total: ${p95Total.toFixed(1)} ms  (pass criterion: < 100 ms)`);
assert.ok(p95Total < 100, `FAIL: p95 seek-to-paint ${p95Total.toFixed(1)} ms ≥ 100 ms`);
console.log('PASS\n');
