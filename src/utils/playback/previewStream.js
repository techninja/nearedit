/**
 * Client-side preview stream.
 *
 * Play flow:
 *   1. surface calls preroll(time, fps) → Promise
 *   2. stream sends preview_preroll burst (keepAll on server), fires onBufferChange
 *   3. Promise resolves when bufferFrames frames are ready
 *   4. transport engine starts; surface calls startPlay()
 *   5. paintAt() called each rAF tick; requestAhead() keeps the buffer full
 *
 * Browser only — uses WebSocket, createImageBitmap, Blob.
 * @module utils/playback/previewStream
 */

import { createStreamState } from './previewStreamState.js';
import { BUFFER_TARGET_SECS } from './previewStreamUtils.js';
import { openWs } from './previewStreamWs.js';

export const debugStream = false;
const log = (...args) => {
  if (debugStream) console.log('[preview-stream]', ...args);
};

export function openPreview(projectId, adaptationId, width, height) {
  let readyCallback = null;
  let cacheCallback = null;
  let pendingMeta = null;

  const send = (msg) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };

  const state = createStreamState(send);
  const { s, buf } = state;

  const wsObj = openWs({
    projectId,
    adaptationId,
    width,
    height,
    state,
    onReady: () => readyCallback?.(),
    onCacheProgress: (cs) => cacheCallback?.(cs),
    setPendingMeta: (m) => {
      pendingMeta = m;
    },
    getPendingMeta: () => pendingMeta,
  });
  const { ws, cacheCoversWindow } = wsObj;

  return {
    seek(time) {
      const handled = state.seek(time);
      log(`seek → t=${time.toFixed(3)}`);
      if (!handled) send({ type: 'preview_seek', time });
    },

    setLoop(start, end) {
      state.setLoop(start, end);
    },

    preroll(time, fps = 30) {
      console.log(
        `[preview-stream] preroll() t=${time.toFixed(3)} fps=${fps} target (${BUFFER_TARGET_SECS}s)`,
      );
      return state.preroll(time, fps, cacheCoversWindow, s.bufferCallback);
    },

    startPlay(time) {
      const size = state.startPlay();
      console.log(
        `[preview-stream] startPlay t=${time.toFixed(3)} buffer=${size} bufferFrames=${s.bufferFrames}`,
      );
    },

    paintAt(time) {
      if (!s.playing) return;
      const frameIdx = Math.round(time * s.playFps);
      let best = null,
        bestIdx = -1;
      for (const [idx, frame] of buf.buffer) {
        if (idx <= frameIdx && idx > bestIdx) {
          best = frame;
          bestIdx = idx;
        }
      }
      if (best) {
        s.frameCallback?.({ time: bestIdx / s.playFps, bitmap: best.bitmap, ms: best.ms });
        buf.evict(frameIdx);
      } else {
        log(`MISS frame ${frameIdx} t=${time.toFixed(3)} buffer=${buf.buffer.size}`);
      }
      state.requestPreroll(frameIdx + 1, s.bufferFrames);
    },

    stop() {
      log('stop');
      state.stopPlay();
      send({ type: 'preview_stop' });
    },

    invalidate() {
      buf.clear();
      s.renderingFrames.clear();
      send({ type: 'preview_invalidate' });
    },

    onFrame(cb) {
      s.frameCallback = cb;
    },
    onReady(cb) {
      readyCallback = cb;
    },
    onCacheProgress(cb) {
      cacheCallback = cb;
      cb(wsObj.lastCacheState);
    },
    onBufferChange(cb) {
      s.bufferCallback = cb;
      cb({
        filling: false,
        fill: 1,
        startIdx: 0,
        fps: 30,
        bufferFrames: s.bufferFrames,
        requested: s.requested,
        bufferedFrames: new Set(buf.buffer.keys()),
        renderingFrames: new Set(),
      });
    },
    close() {
      state.stopPlay();
      buf.clear();
      ws.close();
    },
  };
}
