/**
 * Per-pixel cache status band for the ruler.
 * Extracted from rulerCache.js.
 * @module utils/timeline/draw/rulerCacheBand
 */

import { LOOP_BAND_H } from '#utils/timeline/layout.js';
import { timeToX } from '#utils/timeline/viewport.js';

/** @typedef {import('./scene.js').Scene} Scene */

/**
 * Cache status band: true per-frame state rendered pixel by pixel.
 *
 * Priority (highest wins per pixel):
 *   Invalidated  dim red       stale hash, re-render pending
 *   Buffered     bright green  decoded bitmap in client buffer
 *   Cached       green         on disk with valid hash
 *   Requested    light blue    sent to server, in flight
 *   Queued       dim teal      fill job will reach it
 * @param {Scene} scene
 */
export function drawCacheStatusBand(scene) {
  const { ctx, vp, cacheState, bufferFill, doc, palette } = scene;
  if (!cacheState?.totalFrames) return;
  const fps = doc?.fps || 30;
  const totalTime = cacheState.totalFrames / fps;
  const x0edit = Math.round(timeToX(vp, 0));
  const x1edit = Math.round(timeToX(vp, totalTime));
  if (x1edit <= x0edit) return;

  const y = 1;
  const h = LOOP_BAND_H - 3;
  const trackX0 = Math.max(0, x0edit);
  const trackX1 = Math.min(vp.width, x1edit);
  if (trackX1 <= trackX0) return;

  const cachedRanges = cacheState.ranges ?? [];
  const invalidRanges = cacheState.invalidatedRanges ?? [];
  const buffered = bufferFill?.bufferedFrames;
  const rendering = bufferFill?.renderingFrames;
  const requestedHWM = bufferFill?.requested ?? -1;
  const isFilling = cacheState.filling;

  const inRanges = (ranges, frame) => {
    for (let i = 0; i < ranges.length; i++) {
      if (frame >= ranges[i][0] && frame <= ranges[i][1]) return true;
    }
    return false;
  };

  ctx.save();
  let runColor = null,
    runAlpha = 0,
    runX = -1;
  const flush = (endX) => {
    if (runColor !== null && runX >= 0 && endX > runX) {
      ctx.globalAlpha = runAlpha;
      ctx.fillStyle = runColor;
      ctx.fillRect(runX, y, endX - runX, h);
    }
    runColor = null;
    runX = -1;
  };

  for (let px = trackX0; px < trackX1; px++) {
    const frame = Math.round(((px + vp.scrollX) / vp.pps) * fps);
    if (frame < 0 || frame >= cacheState.totalFrames) {
      flush(px);
      continue;
    }
    let color, alpha;
    if (inRanges(invalidRanges, frame)) {
      color = palette.danger;
      alpha = 0.5;
    } else if (buffered?.has(frame)) {
      color = palette.success;
      alpha = 0.9;
    } else if (inRanges(cachedRanges, frame)) {
      color = palette.region;
      alpha = 0.55;
    } else if (rendering?.has(frame)) {
      color = palette.warning;
      alpha = 0.85;
    } else if (frame <= requestedHWM && frame >= (bufferFill?.startIdx ?? 0)) {
      color = palette.info;
      alpha = 0.6;
    } else if (isFilling) {
      color = palette.snap;
      alpha = 0.2;
    } else {
      flush(px);
      continue;
    }
    if (color === runColor && alpha === runAlpha) continue;
    flush(px);
    runColor = color;
    runAlpha = alpha;
    runX = px;
  }
  flush(trackX1);

  if (isFilling && bufferFill?.startIdx !== null && bufferFill?.startIdx !== undefined) {
    const pulse = 0.35 + 0.35 * Math.sin(performance.now() / 200);
    const px = Math.round(timeToX(vp, bufferFill.startIdx / (bufferFill.fps || 30)));
    if (px >= 0 && px <= vp.width) {
      ctx.globalAlpha = pulse;
      ctx.fillStyle = palette.text;
      ctx.fillRect(Math.max(0, px - 1), y, 3, h);
    }
  }
  ctx.restore();
}
