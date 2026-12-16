/**
 * WebSocket handler for the preview_* message family.
 * Renders frames on the server using the same compositor path as export,
 * streams them to the browser as JSON metadata + binary JPEG pairs.
 * Server-side only (Node / @napi-rs/canvas).
 * @module api/preview-stream
 */

import { requireProject } from './projects/store.js';
import { findAdaptation } from './projects/adaptations.js';
import { buildFrameVersionFn } from './preview-stream-cache.js';
import { stopFill } from './preview-stream-fill.js';
import { openSession } from './preview-stream-session.js';
import { sendCacheState, startFillFromFrame, enqueueSend } from './preview-stream-queue.js';

/** @type {WeakMap<object, Session>} ws → active session */
const sessions = new WeakMap();

/**
 * @typedef {{
 *   edl: any, project: any,
 *   hosts: ReturnType<import('./render/canvas/host.js').createCanvasHost>[],
 *   width: number, height: number,
 *   updatedAt: string,
 *   frameVersionFn: (frameIdx: number) => string,
 *   totalFrames: number,
 *   probes: Map<string, any>,
 *   sources: Map<string, any>,
 *   proxies: Map<string, string>,
 *   decoders: ReturnType<import('./preview-stream-decoders.js').createSequentialDecoderPool>,
 *   cache: import('./preview-stream-cache.js').FrameCache|null,
 *   pending: number[],
 *   rendering: boolean,
 *   keepAll: boolean,
 *   _fillCancel: (() => void)|null,
 * }} Session
 */

/**
 * Route an inbound preview_* message.
 * @param {any} ws
 * @param {any} message
 */
export async function handlePreviewMessage(ws, message) {
  switch (message.type) {
    case 'preview_open': {
      try {
        const session = await openSession(ws, message, startFillFromFrame, sendCacheState);
        sessions.set(ws, session);
      } catch (err) {
        console.error('[preview-stream] preview_open error:', err.message);
        ws.send(JSON.stringify({ type: 'preview_error', message: err.message }));
      }
      break;
    }

    case 'preview_seek': {
      const session = sessions.get(ws);
      if (!session) return;
      session.keepAll = false;
      session.decoders.closeAll();
      enqueueSend(ws, session, message.time);
      break;
    }

    case 'preview_preroll': {
      const session = sessions.get(ws);
      if (!session) return;
      session.keepAll = true;
      if (session.cache) {
        const fps = session.edl.fps || 30;
        const startFrame = Math.round(message.times[0] * fps);
        sendCacheState(ws, session);
        const { filled } = session.cache.cachedRanges(
          session.edl._adaptationId ?? '',
          session.frameVersionFn,
          session.totalFrames,
          session.width,
          session.height,
        );
        if (filled < session.totalFrames) startFillFromFrame(session, ws, startFrame);
      }
      for (const time of message.times) enqueueSend(ws, session, time);
      break;
    }

    case 'preview_invalidate': {
      const session = sessions.get(ws);
      if (!session) return;
      try {
        const { project } = requireProject(message.projectId ?? session.edl._projectId ?? '');
        const adaptationId = session.edl._adaptationId ?? '';
        const adaptation = findAdaptation(project, adaptationId);
        // Re-read the EDL from disk so text edits, generator changes etc. are picked up.
        const freshEdl = adaptation.edl;
        freshEdl._adaptationId = adaptationId;
        freshEdl._projectId = session.edl._projectId;
        session.edl = freshEdl;
        session.project = project;
        const compositionVersions = new Map(
          (project.compositions || []).map((c) => [c.id, c.updatedAt || '']),
        );
        const fps = freshEdl.fps || 30;
        session.frameVersionFn = buildFrameVersionFn(
          session.updatedAt,
          fps,
          freshEdl.tracks || [],
          compositionVersions,
        );
        console.log(`[preview-stream] preview_invalidate: reloaded EDL + rebuilt frameVersionFn`);
        sendCacheState(ws, session);
        startFillFromFrame(session, ws, 0);
      } catch (err) {
        console.error('[preview-stream] preview_invalidate error:', err.message);
      }
      break;
    }

    case 'preview_preroll_done': {
      const session = sessions.get(ws);
      if (session) session.keepAll = false;
      break;
    }

    case 'preview_play':
    case 'preview_stop':
    default:
      break;
  }
}

/** Clean up when the socket closes. */
export async function closePreviewSession(ws) {
  const session = sessions.get(ws);
  if (session) {
    stopFill(session);
    session.decoders.closeAll();
    await session.cache?.close().catch(() => {});
  }
  sessions.delete(ws);
}
