/**
 * Mutable state and inner helpers for the client-side preview stream.
 * Extracted from previewStream.js to keep each module under the line limit.
 * Browser only.
 * @module utils/playback/previewStreamState
 */

import { createPreviewBuffer } from './previewBuffer.js';
import { MIN_BUFFER_FRAMES, computeBufferFrames } from './previewStreamUtils.js';
import { preroll as _preroll } from './previewStreamPreroll.js';
import { notifyBuffer as _notifyBuffer } from './previewStreamNotify.js';

const EMA_ALPHA = 0.15;

/** Create the shared mutable state and inner helpers for one preview session. */
export function createStreamState(send) {
  const s = {
    playing: false,
    playFps: 30,
    bufferFrames: MIN_BUFFER_FRAMES,
    smoothedRenderMs: -1,
    requested: -1,
    prerollStartIdx: 0,
    seekFrameIdx: -1,
    prerollResolve: null,
    frameCallback: null,
    bufferCallback: null,
    renderingFrames: new Set(),
    filling: false,
  };
  let loopStartIdx = -1,
    loopEndIdx = -1;

  const buf = createPreviewBuffer({
    getPlayFps: () => s.playFps,
    getBufferFrames: () => s.bufferFrames,
    getPrerollStartIdx: () => s.prerollStartIdx,
    getLoopRange: () => ({ start: loopStartIdx, end: loopEndIdx }),
    onBitmap(frameIdx, bitmap, ms) {
      s.renderingFrames.delete(frameIdx);
      const totalMs = (ms.decode || 0) + (ms.compose || 0) + (ms.encode || 0);
      if (totalMs > 0) {
        s.smoothedRenderMs =
          s.smoothedRenderMs < 0
            ? totalMs
            : s.smoothedRenderMs * (1 - EMA_ALPHA) + totalMs * EMA_ALPHA;
        if (!s.filling) {
          const computed = computeBufferFrames(s.playFps, s.smoothedRenderMs);
          if (computed !== s.bufferFrames) s.bufferFrames = computed;
        }
      }
      const time = frameIdx / s.playFps;
      if (!s.playing && !s.filling) {
        if (frameIdx === s.seekFrameIdx) s.frameCallback?.({ time, bitmap, ms });
      }
      notifyBuffer();
    },
  });

  function notifyBuffer() {
    _notifyBuffer(s, buf);
  }

  function requestPreroll(fromFrame, count = s.bufferFrames) {
    const times = [];
    for (let i = 0; i < count; i++) {
      const idx = fromFrame + i;
      if (buf.buffer.has(idx) || idx <= s.requested) continue;
      s.requested = idx;
      times.push(idx / s.playFps);
    }
    if (times.length === 0) return;
    send({ type: 'preview_preroll', times });
    notifyBuffer();
  }

  function stopPlay() {
    s.playing = false;
    s.filling = false;
    if (s.prerollResolve) {
      const r = s.prerollResolve;
      s.prerollResolve = null;
      r();
    }
    send({ type: 'preview_preroll_done' });
  }

  return {
    s,
    buf,
    notifyBuffer,
    requestPreroll,
    stopPlay,
    seek(time) {
      stopPlay();
      s.requested = -1;
      const frameIdx = Math.round(time * s.playFps);
      s.seekFrameIdx = frameIdx;
      s.prerollStartIdx = frameIdx;
      if (buf.buffer.has(frameIdx)) {
        const { bitmap, ms } = buf.buffer.get(frameIdx);
        s.frameCallback?.({ time, bitmap, ms });
        notifyBuffer();
        return true;
      }
      notifyBuffer();
      return false;
    },
    setLoop(start, end) {
      loopStartIdx = start >= 0 ? Math.round(start * s.playFps) : -1;
      loopEndIdx = end >= 0 ? Math.round(end * s.playFps) : -1;
    },
    startPlay() {
      s.playing = true;
      s.filling = false;
      s.seekFrameIdx = -1;
      send({ type: 'preview_preroll_done' });
      return buf.buffer.size;
    },
    preroll(time, fps, cacheCoversWindow, bufferCallbackFn) {
      return _preroll(
        { s, buf, stopPlay, requestPreroll },
        time,
        fps,
        cacheCoversWindow,
        bufferCallbackFn,
      );
    },
  };
}
