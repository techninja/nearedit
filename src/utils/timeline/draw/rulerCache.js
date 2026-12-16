/**
 * Cache-status and buffering-pie overlays for the ruler.
 * Extracted from ruler.js to keep each module under the line limit.
 * @module utils/timeline/draw/rulerCache
 */

import { LOOP_BAND_H } from '#utils/timeline/layout.js';
import { timeToX } from '#utils/timeline/viewport.js';
import { drawCacheStatusBand } from './rulerCacheBand.js';

export { drawCacheStatusBand };

const PIE_R = 6;

/** Interpolate hue 0→120 (red→green) based on fill 0→1, using palette danger/success. */
function bufferColor(fill, palette) {
  const hue = Math.round(fill * 120);
  // Blend between danger (red, hue≈0) and success (green, hue≈120) via CSS hsl.
  // We use the palette's warning at midpoint; for simplicity use a direct hsl
  // that matches the semantic: danger at 0, success at 1.
  return fill < 0.5 ? palette.danger : palette.success;
}

/**
 * Buffering pie: filling arc to the right of the preroll start position.
 * Only shown during active preroll (filling=true) when the cache doesn't
 * already cover the play window.
 * @param {import('./scene.js').Scene} scene
 */
export function drawBufferingPie(scene) {
  const { ctx, vp, bufferFill, palette } = scene;
  if (!bufferFill?.filling) return;
  const { fill, startIdx, fps } = bufferFill;
  const startTime = startIdx / (fps || 30);
  const x = Math.round(timeToX(vp, startTime)) + 6 + PIE_R + 3;
  if (x < 0 || x > vp.width + PIE_R * 2) return;
  const cy = LOOP_BAND_H + 8;
  ctx.save();
  ctx.globalAlpha = 0.95;
  ctx.beginPath();
  ctx.arc(x, cy, PIE_R, 0, 2 * Math.PI);
  ctx.fillStyle = palette.bg;
  ctx.globalAlpha = 0.4;
  ctx.fill();
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = bufferColor(fill, palette);
  ctx.lineWidth = 1;
  ctx.stroke();
  if (fill > 0) {
    ctx.beginPath();
    ctx.moveTo(x, cy);
    ctx.arc(x, cy, PIE_R - 1, -Math.PI / 2, -Math.PI / 2 + fill * 2 * Math.PI);
    ctx.closePath();
    ctx.fillStyle = bufferColor(fill, palette);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Cache status band: true per-frame state rendered pixel by pixel.
 *
 * Priority (highest wins per pixel):
 *   Invalidated  dim red    stale hash, re-render pending
 *   Buffered     bright green  decoded bitmap in client buffer
 *   Cached       green      on disk with valid hash
 *   Requested    light blue  sent to server, in flight
 *   Queued       dim teal   fill job will reach it
 *   None         transparent
 * @param {import('./scene.js').Scene} scene
 */
