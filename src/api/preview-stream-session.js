/**
 * Session construction for the preview stream.
 * Handles the preview_open message: probes sources, builds the session
 * object, opens the cache and starts the background fill.
 * Extracted from preview-stream.js to keep each module under the line limit.
 * Server-side only.
 * @module api/preview-stream-session
 */

import { requireProject } from './projects/store.js';
import { findAdaptation } from './projects/adaptations.js';
import { readCompositionEdl } from './projects/compositions.js';
import { createCanvasHost } from './render/canvas/host.js';
import { readSidecar } from './lib/sidecar.js';
import { describeSource } from './render/sources.js';
import { createSequentialDecoderPool } from './preview-stream-decoders.js';
import { ensureProxy, isSlowSource } from './preview-stream-proxy.js';
import { openCache, buildFrameVersionFn } from './preview-stream-cache.js';
import os from 'node:os';

const PARALLEL_RENDERS = Math.min(4, os.cpus().length);

/** Collect source file probes from a set of tracks. */
export function collectProbes(tracks, probes) {
  for (const track of tracks || []) {
    for (const clip of track.clips || []) {
      const file = clip.sourceFile;
      if (file && !probes.has(file)) {
        const sidecar = readSidecar(file);
        if (sidecar?.hasVideo || sidecar?.hasAudio) probes.set(file, sidecar);
      }
    }
  }
}

/**
 * Handle preview_open: build a Session, open the cache, start fill.
 * Returns the new session or throws on error.
 * @param {any} ws
 * @param {any} message
 * @param {(session: any, ws: any, startFrame: number) => void} startFillFromFrame
 * @param {(ws: any, session: any, filling?: boolean) => void} sendCacheState
 * @returns {Promise<import('./preview-stream.js').Session>}
 */
export async function openSession(ws, message, startFillFromFrame, sendCacheState) {
  const { projectId, adaptationId, width = 960, height = 540 } = message;
  const { project, dir: projectFolder } = requireProject(projectId);
  const adaptation = findAdaptation(project, adaptationId);
  const edl = adaptation.edl;

  const probes = new Map();
  collectProbes(edl.tracks, probes);
  for (const comp of project.compositions || []) {
    try {
      collectProbes(readCompositionEdl(project, comp.id)?.tracks, probes);
    } catch (e) {
      console.log('[preview-stream] collectProbes comp error', comp.id, e.message);
    }
    if (comp.kind === 'beat_swap') {
      for (const slot of comp.params?.pool || []) {
        try {
          collectProbes(readCompositionEdl(project, slot.compositionId)?.tracks, probes);
        } catch (e) {
          console.log('[preview-stream] collectProbes slot error', slot.compositionId, e.message);
        }
      }
    }
  }
  console.log(
    `[preview-stream] probes: ${[...probes.keys()].map((f) => f.split('/').pop()).join(', ')}`,
  );

  const hosts = Array.from({ length: PARALLEL_RENDERS }, () => createCanvasHost());
  const sources = new Map();
  for (const [file, probe] of probes) sources.set(file, describeSource(probe));
  const decoders = createSequentialDecoderPool();
  const proxies = new Map();

  const fps = edl.fps || 30;
  const totalFrames = Math.ceil(
    (edl.tracks || [])
      .flatMap((t) => t.clips || [])
      .reduce(
        (m, c) => Math.max(m, c.timelineEnd ?? (c.timelineStart || 0) + (c.duration || 0)),
        0,
      ) * fps,
  );
  const updatedAt = adaptation.updatedAt || edl.updatedAt || '';
  const compositionVersions = new Map(
    (project.compositions || []).map((c) => [c.id, c.updatedAt || '']),
  );
  const frameVersionFn = buildFrameVersionFn(updatedAt, fps, edl.tracks || [], compositionVersions);
  edl._adaptationId = adaptationId;
  edl._projectId = projectId;

  const session = {
    edl,
    project,
    hosts,
    width,
    height,
    updatedAt,
    frameVersionFn,
    totalFrames,
    probes,
    sources,
    proxies,
    decoders,
    cache: null,
    pending: [],
    rendering: false,
    keepAll: false,
    _fillCancel: null,
  };

  ws.send(JSON.stringify({ type: 'preview_ready' }));
  console.log(
    `[preview-stream] preview_open adaptation=${adaptationId} updatedAt=${updatedAt} totalFrames=${totalFrames}`,
  );

  openCache(projectFolder, adaptationId, fps, width, height)
    .then((cache) => {
      session.cache = cache;
      sendCacheState(ws, session);
      const { filled } = cache.cachedRanges(
        adaptationId,
        frameVersionFn,
        totalFrames,
        width,
        height,
      );
      if (filled < totalFrames) startFillFromFrame(session, ws, 0);
    })
    .catch((err) => {
      console.error('[preview-stream] cache open error:', err.message);
    });

  for (const [file, probe] of probes) {
    if (isSlowSource(probe))
      ensureProxy(file, probe)
        .then((p) => {
          if (p) proxies.set(file, p);
        })
        .catch(() => {});
  }

  return session;
}
