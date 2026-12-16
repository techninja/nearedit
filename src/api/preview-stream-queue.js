/**
 * Frame queue and cache-state helpers for the preview stream.
 * Extracted from preview-stream.js to keep each module under the line limit.
 * Server-side only.
 * @module api/preview-stream-queue
 */

import { startFill } from './preview-stream-fill.js';
import { renderOneFrame, renderOneFrameCached } from './preview-stream-render.js';
import os from 'node:os';

const PARALLEL_RENDERS = Math.min(4, os.cpus().length);

/**
 * Send the real cache state to the client by scanning the disk index.
 * @param {any} ws
 * @param {import('./preview-stream.js').Session} session
 * @param {boolean} [filling]
 */
export function sendCacheState(ws, session, filling = false) {
  const { cache, edl, frameVersionFn, totalFrames, width, height } = session;
  if (!cache || ws.readyState !== ws.OPEN) return;
  const adaptationId = edl._adaptationId ?? '';
  const { ranges, filled } = cache.cachedRanges(
    adaptationId,
    frameVersionFn,
    totalFrames,
    width,
    height,
  );
  ws.send(JSON.stringify({ type: 'preview_cache_progress', filled, totalFrames, ranges, filling }));
}

/** Shared fill-start helper. */
export function startFillFromFrame(session, ws, startFrame) {
  startFill(
    session,
    ws,
    startFrame,
    async (sess, time, slot, fillHosts, fillDecoders) => {
      const { jpeg } = await renderOneFrame(sess, time, slot, fillHosts, fillDecoders);
      return jpeg;
    },
    (fillFrame, filling) => sendCacheState(ws, session, filling),
    (frames) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'preview_rendering', frames }));
    },
  );
}

/**
 * Enqueue a seek.
 * @param {any} ws
 * @param {import('./preview-stream.js').Session} session
 * @param {number} time
 */
export function enqueueSend(ws, session, time) {
  if (session.pending.includes(time)) return;
  if (session.rendering && !session.keepAll) {
    session.pending = [time];
  } else {
    session.pending.push(time);
  }
  if (!session.rendering) drainQueue(ws, session);
}

/** @param {any} ws @param {import('./preview-stream.js').Session} session */
export async function drainQueue(ws, session) {
  session.rendering = true;
  let newCacheEntries = 0;
  while (session.pending.length > 0) {
    if (ws.readyState !== ws.OPEN) break;
    const batch = session.pending.splice(0, PARALLEL_RENDERS);
    const fps = session.edl.fps || 30;
    if (ws.readyState === ws.OPEN)
      ws.send(
        JSON.stringify({
          type: 'preview_rendering',
          frames: batch.map((t) => Math.round(t * fps)),
        }),
      );
    const results = await Promise.allSettled(
      batch.map((time, slot) =>
        renderOneFrameCached(session, time, slot).then((r) => ({ time, ...r })),
      ),
    );
    for (const result of results) {
      if (ws.readyState !== ws.OPEN) break;
      if (result.status === 'fulfilled') {
        const { time, jpeg, ms } = result.value;
        if (ms.decode > 0 || ms.compose > 0 || ms.encode > 0) newCacheEntries++;
        ws.send(JSON.stringify({ type: 'preview_frame', time, ms }));
        ws.send(jpeg);
      } else {
        console.error('[preview-stream] renderOneFrame error:', result.reason?.message);
        if (ws.readyState === ws.OPEN)
          ws.send(JSON.stringify({ type: 'preview_error', message: result.reason?.message }));
      }
    }
  }
  if (newCacheEntries > 0 && session.cache) {
    session.cache.flush().catch(() => {});
    sendCacheState(ws, session);
  }
  session.rendering = false;
}
