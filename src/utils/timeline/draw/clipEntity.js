/**
 * Entity filmstrip for generator and composition clips.
 * Tiles one entity frame per tileWidth pixels across the clip body,
 * fetching frames from the entity cache via entityThumbCache.
 * @module utils/timeline/draw/clipEntity
 */

import { getEntityFrame } from '#utils/timeline/entityThumbCache.js';

/** @typedef {import('./scene.js').Scene} Scene */
/** @typedef {{ x0: number, x1: number, y: number, height: number }} Box */

/**
 * Draw entity frames tiled across a clip's body.
 * Returns true when at least one frame was drawn (caller skips the swatch).
 * @param {Scene} scene
 * @param {any} clip
 * @param {Box} box
 * @param {string} projectId
 * @param {string} adaptationId
 * @returns {boolean}
 */
export function drawEntityStrip(scene, clip, box, projectId, adaptationId) {
  const { ctx, vp } = scene;
  const tileWidth = Math.max(8, box.height * (16 / 9));
  const left = Math.max(box.x0, 0);
  const right = Math.min(box.x1, vp.width);
  if (right <= left) return false;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, box.y, right - left, box.height);
  ctx.clip();
  let drew = false;
  const origin = box.x0;
  const firstTile = Math.floor((left - origin) / tileWidth);
  const clipDur = clip.timelineEnd - clip.timelineStart;
  const fps = scene.doc.fps || 30;
  for (let i = firstTile; origin + i * tileWidth < right; i++) {
    const tileX = origin + i * tileWidth;
    const sourceTime = Math.max(0, clip.sourceIn || 0) + (tileX + tileWidth / 2 - box.x0) / vp.pps;
    const t = Math.max(0, Math.min(sourceTime, clipDur - 1 / fps));
    const w = Math.round(tileWidth);
    const h = Math.round(box.height);
    const frame = getEntityFrame(clip.clipId, projectId, adaptationId, t, w, h);
    if (frame.state === 'ready' && frame.bitmap) {
      ctx.drawImage(frame.bitmap, tileX, box.y, tileWidth + 0.5, box.height);
      drew = true;
    }
  }
  ctx.restore();
  return drew;
}
