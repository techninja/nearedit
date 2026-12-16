/**
 * Entity filmstrip for generator, composition and title clips.
 * Tiles one entity frame per tileWidth pixels across the clip body,
 * fetching frames from the entity cache via entityThumbCache.
 * @module utils/timeline/draw/clipEntity
 */

import { getEntityFrame } from '#utils/timeline/entityThumbCache.js';

/** @typedef {import('./scene.js').Scene} Scene */
/** @typedef {{ x0: number, x1: number, y: number, height: number }} Box */

/** Top padding so the clip colour band stays visible above the strip. */
const PAD_TOP = 4;

/** Checkerboard so transparent frames don't look black. */
function checkerPattern(ctx, palette) {
  const s = 6;
  const pat = document.createElement('canvas');
  pat.width = s * 2;
  pat.height = s * 2;
  const pc = pat.getContext('2d');
  pc.fillStyle = palette.grid;
  pc.fillRect(0, 0, s * 2, s * 2);
  pc.fillStyle = palette.bg;
  pc.fillRect(0, 0, s, s);
  pc.fillRect(s, s, s, s);
  return ctx.createPattern(pat, 'repeat');
}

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
  const { ctx, vp, palette } = scene;
  const stripY = box.y + PAD_TOP;
  const stripH = box.height - PAD_TOP;
  if (stripH < 4) return false;
  const tileWidth = Math.max(8, stripH * (16 / 9));
  const left = Math.max(box.x0, 0);
  const right = Math.min(box.x1, vp.width);
  if (right <= left) return false;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, stripY, right - left, stripH);
  ctx.clip();
  ctx.fillStyle = checkerPattern(ctx, palette);
  ctx.fillRect(left, stripY, right - left, stripH);
  let drew = false;
  const origin = box.x0;
  const firstTile = Math.floor((left - origin) / tileWidth);
  const clipDur = clip.timelineEnd - clip.timelineStart;
  const fps = scene.doc.fps || 30;
  const isComp = !!clip.composition?.compositionId;
  for (let i = firstTile; origin + i * tileWidth < right; i++) {
    const tileX = origin + i * tileWidth;
    const offsetSecs = (tileX + tileWidth / 2 - box.x0) / vp.pps;
    // Composition clips need absolute timeline time for beat-swap slot resolution.
    // All other clips use clip-local time (0 = clip start).
    const t = isComp
      ? Math.max(
          clip.timelineStart,
          Math.min(clip.timelineStart + offsetSecs, clip.timelineEnd - 1 / fps),
        )
      : Math.max(0, Math.min(Math.max(0, clip.sourceIn || 0) + offsetSecs, clipDur - 1 / fps));
    const w = Math.round(tileWidth);
    const h = Math.round(stripH);
    const frame = getEntityFrame(clip.clipId, projectId, adaptationId, t, w, h);
    if (frame.state === 'ready' && frame.bitmap) {
      ctx.drawImage(frame.bitmap, tileX, stripY, tileWidth + 0.5, stripH);
      drew = true;
    }
  }
  ctx.restore();
  return drew;
}
