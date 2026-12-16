/**
 * Preview surface — owns the preview canvas for `<video-preview>`: sizes it
 * to its container at the output aspect ratio, follows container resizes
 * and device-pixel-ratio changes, and paints bitmaps from the server
 * preview stream.
 * @module utils/playback/previewSurface
 */

import { openPreview } from '#utils/playback/previewStream.js';
import { setBufferState, setCacheState, getCacheState } from '#utils/playback/bufferState.js';
import { getView } from '#utils/editor/view.js';
import { registerPlayGate, waitForAudio } from '#utils/playback/transport.js';
import { watchPixelRatio, fitCanvas } from '#utils/playback/previewSurfaceSize.js';
import { onDocChange } from '#utils/editor/session.js';

/**
 * @typedef {ReturnType<typeof createPreviewSurface>} PreviewSurface
 */

/**
 * Bind a canvas to its container and a server preview stream.
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} box
 * @param {{ projectId: string, adaptationId: string }} ids
 * @param {typeof openPreview} [streamFactory]
 */
export function createPreviewSurface(canvas, box, ids, streamFactory = openPreview) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let resolution = '';
  let paints = 0;

  function fit() {
    fitCanvas(canvas, box, resolution);
  }
  function follow(doc) {
    if (doc.resolution === resolution) return;
    resolution = doc.resolution;
    fit();
  }

  // ── stream ────────────────────────────────────────────────────────────────
  const stream = streamFactory(ids.projectId, ids.adaptationId, 960, 540);

  stream.onFrame(({ bitmap }) => {
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    paints++;
  });

  stream.onBufferChange(setBufferState);
  stream.onCacheProgress(setCacheState);

  // ── sizing ────────────────────────────────────────────────────────────────
  const observer = new ResizeObserver(fit);
  observer.observe(box);
  const stopWatching = watchPixelRatio(fit);

  function syncLoop() {
    const v = getView();
    if (v.loopEnabled) stream.setLoop(v.loopStart, v.loopEnd);
    else stream.setLoop(-1, -1);
  }

  // Register as the transport play gate: preroll frames before the engine starts.
  registerPlayGate(async (from, fps) => {
    console.log(`[preview-surface] play gate called from=${from.toFixed(3)} fps=${fps}`);
    syncLoop();
    // Video preroll and audio readiness run in parallel — both must be ready
    await Promise.all([stream.preroll(from, fps), waitForAudio(1500)]);
    console.log('[preview-surface] preroll done, calling startPlay');
    stream.startPlay(from);
  });

  function doInvalidate() {
    const current = getCacheState();
    setCacheState({ ...current, invalidatedRanges: current.ranges, ranges: [] });
    stream.invalidate();
    // Re-request the current frame so the preview updates immediately.
    stream.seek(getView().playheadPosition);
  }

  // Invalidate preview cache on any real doc change (text edits, clip moves, etc.)
  const stopDocWatch = onDocChange((_doc, info) => {
    if (info.transient || info.reason === 'load') return;
    doInvalidate();
  });

  // Invalidate on composition param changes (beat-swap, etc.)
  const onCompositionParamsChanged = () => doInvalidate();
  window.addEventListener('composition-params-changed', onCompositionParamsChanged);

  // ── public API (matches what video-preview.js and tests expect) ───────────
  return {
    /** Minimal shim so existing tests that read compositor.stats() don't crash. */
    compositor: {
      stats: () => ({ paints, images: 0, slots: [] }),
      invalidate: () => {},
    },

    /** Paused: show the frame at `time` (scrub). */
    show(doc, time) {
      this._playing = false;
      stream.stop();
      setBufferState({ filling: false, fill: 1, startIdx: 0, fps: 30, bufferFrames: 90 });
      follow(doc);
      stream.seek(time);
    },

    /** Playing: the transport clock fires this on every rAF tick. */
    play(doc, time) {
      follow(doc);
      this._playing = true;
      stream.paintAt(time);
    },

    /** Called by transport when playback stops. */
    stopPlay() {
      this._playing = false;
      stream.stop();
    },
    _playing: false,

    /** Stop observing and close the stream. */
    destroy() {
      registerPlayGate(null);
      observer.disconnect();
      stopWatching();
      stopDocWatch();
      window.removeEventListener('composition-params-changed', onCompositionParamsChanged);
      stream.close();
    },
  };
}
