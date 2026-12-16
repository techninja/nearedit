/**
 * Draw loop and change-observer wiring for the timeline stage.
 * Extracted from stage.js.
 * @module utils/timeline/stageLoop
 */

import { store } from 'hybrids';
import UserPrefs from '#store/UserPrefs.js';
import ViewState from '#store/ViewState.js';
import { onPendingRipple, pendingRipple } from '#utils/commands/postRipple.js';
import { onDocChange } from '#utils/editor/session.js';
import { getView } from '#utils/editor/view.js';
import { onLibraryChange, sourceDurations } from '#utils/media/library.js';
import { getPosition, isPlaying, onFrame } from '#utils/playback/transport.js';
import {
  getBufferState,
  onBufferFill,
  getCacheState,
  onCacheFill,
} from '#utils/playback/bufferState.js';
import { onArrival } from './arrivals.js';
import { onEntityFrameLoaded } from '#utils/timeline/entityThumbCache.js';
import { drawScene } from './draw/scene.js';
import { getEdgeTrim, onEdgeTrim } from './edgeTrim.js';
import { setStageSize } from './metrics.js';
import { readPalette, watchTheme } from './palette.js';
import { revealTime } from './scroll.js';
import { countFrame, fitCanvas, noFrames } from './surface.js';

/**
 * Attach the draw loop and all change observers to a stage.
 * Returns a destroy function.
 * @param {import('./stage.js').Stage} stage
 * @returns {() => void} destroy
 */
export function attachLoop(stage) {
  const { canvas } = stage;
  let palette = null;
  let frame = 0;
  let pulseRunning = false;
  let seen = {
    playhead: getView().playheadPosition,
    scrollX: getView().scrollX,
    zoom: getView().zoom,
  };

  stage.stats = noFrames();

  function draw() {
    frame = 0;
    const started = performance.now();
    const { clientWidth: width, clientHeight: height } = canvas;
    setStageSize({ width, height, laneHeight: stage.laneHeight });
    const ctx = fitCanvas(canvas);
    if (!ctx) return;
    palette = palette || readPalette(canvas);
    const view = getView();
    const playhead = isPlaying() ? getPosition() : view.playheadPosition;
    const viewMoved = view.scrollX !== seen.scrollX || view.zoom !== seen.zoom;
    if (playhead !== seen.playhead && !viewMoved && !stage.press) revealTime(playhead);
    seen = { playhead, scrollX: view.scrollX, zoom: view.zoom };
    drawScene({
      ...stage.geometry(),
      ctx,
      view,
      palette,
      selected: new Set(view.selection),
      playhead,
      overlay: stage.overlay,
      durations: sourceDurations(),
      coarse: stage.coarse,
      edgeTrim: getEdgeTrim(),
      rippleSteps: pendingRipple(),
      bufferFill: getBufferState(),
      cacheState: getCacheState(),
    });
    stage.stats = countFrame(stage.stats, performance.now() - started);
  }

  stage.invalidate = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  const observer = new ResizeObserver(stage.invalidate);
  observer.observe(canvas);

  const stops = [
    onDocChange(stage.invalidate),
    store.observe(ViewState, stage.invalidate),
    store.observe(UserPrefs, stage.invalidate),
    onEdgeTrim(stage.invalidate),
    onPendingRipple(stage.invalidate),
    onLibraryChange(stage.invalidate),
    onArrival(stage.invalidate),
    onEntityFrameLoaded(stage.invalidate),
    onFrame(stage.invalidate),
    onBufferFill(() => {
      stage.invalidate();
      if (getBufferState().filling && !pulseRunning) {
        pulseRunning = true;
        const pulse = () => {
          if (!getBufferState().filling) {
            pulseRunning = false;
            return;
          }
          stage.invalidate();
          requestAnimationFrame(pulse);
        };
        requestAnimationFrame(pulse);
      }
    }),
    onCacheFill(stage.invalidate),
    watchTheme(() => {
      palette = null;
      stage.invalidate();
    }),
  ];

  stage.invalidate();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    for (const stop of stops) stop();
  };
}
