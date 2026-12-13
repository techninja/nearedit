/**
 * The frame compositor — draw the picture of a document at a moment onto a
 * Canvas 2D context. The browser preview and the server render both call
 * this one function, so what is previewed is what renders.
 *
 * Back to front: the background colour; then each visible video track, last
 * first; on a track each clip covering the time, in start order. A track
 * with effects, an opacity below 1 or a blend mode is composed on a surface
 * of its own and then joins the frame as one picture. Last of all, over
 * every track, the captions of the clips that are heard.
 *
 * A frame is a pure function of the document and the time: nothing is
 * remembered from one call to the next except pooled scratch canvases.
 * Isomorphic. Reference: docs/app-spec/COMPOSITOR.md § Layer pipeline.
 * @module utils/compose/drawFrame
 */

import { applyEffects } from './applyEffects.js';
import { drawCaptions } from './captionPass.js';
import { cssColor } from './color.js';
import { composite, drawClip } from './drawClip.js';
import { frameInfo, timelineTime } from './frame.js';
import { composeFor } from './host.js';
import {
  enabledEffects,
  trackLayers,
  trackNeedsSurface,
  trackOpacity,
  tracksBackToFront,
} from './layers.js';

/**
 * Draw one track's clips, through a track surface when the track needs one.
 * @param {any} ctx
 * @param {any} track
 * @param {import('./drawClip.js').FrameRun} run
 */
function drawTrack(ctx, track, run) {
  const layers = trackLayers(track, run.time);
  if (!layers.length) return;
  const needsSurface = trackNeedsSurface(track);
  // During a cross-fade two clips are live at once. Each must composite
  // against the background independently — drawing them both onto the same
  // context in sequence would blend the second clip against the already-drawn
  // first, making the dissolve wrong. Give each its own surface and composite
  // the results in order.
  if (layers.length > 1 && !needsSurface) {
    const { pool } = run.compose;
    for (const layer of layers) {
      const surface = pool.acquire();
      drawClip(surface.ctx, layer, run);
      composite(ctx, surface, 1, 'normal');
      pool.release(surface);
    }
    return;
  }
  if (!needsSurface) {
    for (const layer of layers) drawClip(ctx, layer, run);
    return;
  }
  const opacity = trackOpacity(track);
  if (!(opacity > 0)) return;
  const { pool } = run.compose;
  const surface = pool.acquire();
  if (layers.length > 1) {
    // Cross-fade inside a track surface: same independent-surface treatment.
    for (const layer of layers) {
      const clip = pool.acquire();
      drawClip(clip.ctx, layer, run);
      composite(surface.ctx, clip, 1, 'normal');
      pool.release(clip);
    }
  } else {
    for (const layer of layers) drawClip(surface.ctx, layer, run);
  }
  const time = timelineTime(run.edl, run.time, run.frame.fps);
  applyEffects(surface, enabledEffects(track.effects), time, run.frame, run.compose);
  composite(ctx, surface, opacity, track.blendMode);
  pool.release(surface);
}

/**
 * Draw the frame of a document at a time.
 * @param {any} ctx - A Canvas 2D context (browser or server)
 * @param {any} edl - The document
 * @param {number} time - Timeline seconds
 * @param {import('./host.js').HostEnv} env - The host: canvases, images, footage, fonts
 * @param {import('./frame.js').Frame} [frame] - The canvas being drawn;
 *   by default the whole of `ctx.canvas` (see `frameInfo`)
 */
export function drawFrame(
  ctx,
  edl,
  time,
  env,
  frame = frameInfo(edl, ctx.canvas.width, ctx.canvas.height),
  opaque = true,
) {
  const compose = composeFor(env);
  // The document's own fonts, before any text is measured or drawn.
  if (edl.fonts?.length) compose.env.fonts(edl.fonts);
  compose.pool.begin(frame.width, frame.height);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  if (opaque) {
    const bg = edl.background;
    const transparent = bg === null || bg === '' || bg === 'transparent';
    if (!transparent) {
      ctx.fillStyle = cssColor(bg, '#000000');
      ctx.fillRect(0, 0, frame.width, frame.height);
    }
  }
  const run = { edl, time, frame, compose };
  for (const track of tracksBackToFront(edl)) drawTrack(ctx, track, run);
  drawCaptions(ctx, run);
  ctx.restore();
  compose.pool.end();
}
