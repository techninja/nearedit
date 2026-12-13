/**
 * Drop-target overlays for the timeline canvas.
 * Extracted from overlays.js.
 * @module utils/timeline/draw/overlaysDrop
 */

import { RULER_H, laneY } from '#utils/timeline/layout.js';
import { timeToX } from '#utils/timeline/viewport.js';

/** @typedef {import('./scene.js').Scene} Scene */

/**
 * The clip an effect dragged from the Create tab would land on.
 * @param {Scene} scene
 * @param {string} clipId
 */
function drawDropClip(scene, clipId) {
  const { ctx, vp, lanes, doc, palette } = scene;
  for (const lane of lanes) {
    const clip = doc.tracks[lane.index].clips.find((c) => c.clipId === clipId);
    if (!clip) continue;
    const x = timeToX(vp, clip.timelineStart);
    const width = timeToX(vp, clip.timelineEnd) - x;
    const y = laneY(lane, vp.scrollY) + 2;
    ctx.fillStyle = palette.primary;
    ctx.globalAlpha = 0.3;
    ctx.fillRect(x, y, width, lane.height - 4);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette.primary;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, Math.max(0, width - 2), lane.height - 6);
  }
}

/**
 * Where a media item dragged from the bin would land.
 * @param {Scene} scene
 */
export function drawDropTarget(scene) {
  const { ctx, vp, lanes, overlay, palette } = scene;
  if (overlay.dropClipId) drawDropClip(scene, overlay.dropClipId);
  if (!overlay.drop) return;
  const x = Math.round(timeToX(vp, overlay.drop.time));
  const lane = lanes.find((c) => c.trackId === overlay.drop.trackId);
  const y = lane ? laneY(lane, vp.scrollY) : RULER_H;
  const height = lane ? lane.height : vp.height - RULER_H;
  ctx.fillStyle = palette.primary;
  ctx.globalAlpha = 0.16;
  ctx.fillRect(0, y, vp.width, height);
  ctx.globalAlpha = 0.35;
  ctx.fillRect(x, y + 2, 96, height - 4);
  ctx.globalAlpha = 1;
  ctx.fillRect(x - 1, y, 3, height);
}
