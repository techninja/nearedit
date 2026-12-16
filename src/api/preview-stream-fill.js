/**
 * Background cache fill job for the preview stream.
 *
 * Renders from `startFrame` forward to end, then wraps 0 → startFrame.
 * After each batch calls `onProgress()` so the caller can send the real
 * disk-based cache state to the client.
 *
 * Uses its own canvas hosts and decoder pool, isolated from on-demand path.
 * Yields whenever the session has pending interactive seeks.
 *
 * Server-side only.
 * @module api/preview-stream-fill
 */

import { createCanvasHost } from './render/canvas/host.js';
import { createSequentialDecoderPool } from './preview-stream-decoders.js';
import { frameHash } from './preview-stream-cache.js';

const FILL_PARALLEL = 2;
const FLUSH_EVERY = 30;
const PROGRESS_EVERY = 10;
const YIELD_MS = 50;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Start a background fill job for `session`.
 * Safe to call multiple times — a running job is stopped first.
 *
 * @param {import('./preview-stream.js').Session} session
 * @param {any} ws - WebSocket (unused directly; progress goes via onProgress)
 * @param {number} startFrame
 * @param {(session: import('./preview-stream.js').Session, time: number, slot: number, fillHosts: any[], fillDecoders: any) => Promise<Buffer>} renderJpeg
 * @param {(fillFrame: number, filling: boolean) => void} onProgress - Called after each batch
 * @param {(frameIndices: number[]) => void} [onRendering] - Called just before a batch starts rendering
 */
export function startFill(session, ws, startFrame, renderJpeg, onProgress, onRendering) {
  stopFill(session);

  let cancelled = false;
  session._fillCancel = () => {
    cancelled = true;
  };

  const fillHosts = Array.from({ length: FILL_PARALLEL }, () => createCanvasHost());
  const fillDecoders = createSequentialDecoderPool();

  (async () => {
    const { cache } = session;
    if (!cache) return;
    const { totalFrames } = session;
    const fps = session.edl.fps || 30;
    const { frameVersionFn, width, height } = session;
    const adaptationId = session.edl._adaptationId ?? '';
    if (totalFrames <= 0) return;

    const origin = Math.max(0, Math.min(totalFrames - 1, startFrame));
    const order = [];
    for (let i = origin; i < totalFrames; i++) order.push(i);
    for (let i = 0; i < origin; i++) order.push(i);

    console.log(`[preview-fill] starting: ${totalFrames} frames at ${fps}fps from frame ${origin}`);
    let framesSinceFlush = 0;
    let rendered = 0;

    for (let i = 0; i < order.length && !cancelled; i += FILL_PARALLEL) {
      while (session.pending.length > 0 || session.rendering) {
        if (cancelled) break;
        await sleep(YIELD_MS);
      }
      if (cancelled) break;

      const batch = [];
      for (let s = 0; s < FILL_PARALLEL && i + s < order.length; s++) {
        const frameIdx = order[i + s];
        const hash = frameHash(adaptationId, frameVersionFn(frameIdx), frameIdx, width, height);
        if (!cache.has(hash)) batch.push({ frameIdx, hash, slot: s });
      }

      if (batch.length > 0) {
        onRendering?.(batch.map((b) => b.frameIdx));
        const results = await Promise.allSettled(
          batch.map(({ frameIdx, hash, slot }) =>
            renderJpeg(session, frameIdx / fps, slot, fillHosts, fillDecoders).then((jpeg) => ({
              frameIdx,
              hash,
              jpeg,
            })),
          ),
        );
        for (const r of results) {
          if (cancelled) break;
          if (r.status === 'fulfilled') {
            await cache.write(r.value.hash, r.value.jpeg);
            framesSinceFlush++;
            rendered++;
          } else {
            console.error('[preview-fill] frame error:', r.reason?.message);
          }
        }
      }

      if (framesSinceFlush >= FLUSH_EVERY) {
        await cache.flush();
        framesSinceFlush = 0;
      }

      if (rendered % PROGRESS_EVERY === 0 || i + FILL_PARALLEL >= order.length) {
        onProgress(order[Math.min(i + FILL_PARALLEL, order.length - 1)], true);
      }
    }

    fillDecoders.closeAll();
    await cache.flush();

    if (!cancelled) {
      onProgress(0, false);
      console.log(`[preview-fill] done: ${rendered} new frames cached`);
    }
  })().catch((err) => {
    fillDecoders.closeAll();
    if (!cancelled) console.error('[preview-fill] fatal:', err.message);
  });
}

/** @param {import('./preview-stream.js').Session} session */
export function stopFill(session) {
  session._fillCancel?.();
  session._fillCancel = null;
}
