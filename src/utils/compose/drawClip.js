/**
 * One clip of the layer pipeline: resolve keyframes, draw its source
 * (footage, still, generator, title, brand element or composition) with
 * its transform, and composite effects and blend modes on a surface.
 * Isomorphic. Reference: docs/app-spec/COMPOSITOR.md § Layer pipeline.
 * @module utils/compose/drawClip
 */

import { cutoutOf, isPacked } from '#utils/cutout/made.js';
import { resolveClip } from '#utils/edl/animate.js';
import { clipProgress, resolveTransform } from '#utils/edl/geometry.js';
import { videoOpacity } from '#utils/edl/levels.js';
import { parseResolution } from '#utils/edl/factory.js';
import { applyEffects, runModule } from './applyEffects.js';
import { compositeOperation, isBlended } from './blend.js';
import { generatorModule } from './catalog.js';
import { drawCutout } from './cutoutPass.js';
import { drawElement } from './elementLayer.js';
import { clipTime } from './frame.js';
import { pictureSize, warnOnce } from './host.js';
import { enabledEffects } from './layers.js';
import { resolveParams } from './params.js';
import { drawFrameSized, drawPicture, isIdentity } from './place.js';
import { drawTitle } from './text/title.js';
import { drawFrame } from './drawFrame.js';

/** @param {any} ctx @param {import('./pool.js').Surface} surface @param {number} alpha @param {unknown} blendMode */
export function composite(ctx, surface, alpha, blendMode) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = compositeOperation(blendMode);
  ctx.drawImage(surface.canvas, 0, 0);
  ctx.restore();
}

/**
 *
 */
function drawGenerator(ctx, clip, t, alpha, time, run, blank) {
  const { type, seed, params } = clip.generator;
  const module = generatorModule(type);
  if (!module) return warnOnce(`generator:${type}`, `unknown generator "${type}" draws nothing`);
  const { pool, env } = run.compose;
  const values = {
    seed: Number.isFinite(seed) ? seed : 0,
    ...resolveParams(module.params, params),
  };
  const straight = isIdentity(t) && (blank || (module.direct === true && alpha === 1));
  const own = straight ? null : pool.acquire();
  const target = own ? own.ctx : ctx;
  runModule(`generator "${type}"`, target, pool, () =>
    module.draw(target, values, time, run.frame, env),
  );
  if (!own) return;
  drawFrameSized(ctx, own.canvas, run.frame, t, alpha);
  pool.release(own);
}

/**
 *
 */
function drawSource(ctx, layer, t, alpha, time, run, blank) {
  const { clip, kind, sourceTime } = layer;
  const { env } = run.compose;
  if (kind === 'element') return drawElement(ctx, layer, t, alpha, run, drawClip);
  if (kind === 'generator') return drawGenerator(ctx, clip, t, alpha, time, run, blank);
  if (kind === 'title') return drawTitle(ctx, clip.text, t, alpha, time, run.frame, run.compose);
  if (kind === 'composition') {
    const compEdl = env.compositionEdl(clip, run.edl, run.time);
    if (!compEdl) return;
    const out = parseResolution(compEdl.resolution);
    const surface = run.compose.pool.acquire(out.width, out.height);
    const compFrame = {
      width: out.width,
      height: out.height,
      scale: 1,
      fps: compEdl.fps || run.frame.fps,
      outWidth: out.width,
      outHeight: out.height,
    };
    const sourceIn = Math.max(0, clip.sourceIn ?? 0);
    const localTime = compEdl._localTime ?? sourceIn + (run.time - clip.timelineStart);
    const dissolve = env.compositionDissolve(clip, run.edl, run.time);
    drawFrame(surface.ctx, compEdl, localTime, env, compFrame, false);
    if (dissolve) {
      const inSurface = run.compose.pool.acquire(out.width, out.height);
      drawFrame(inSurface.ctx, dissolve.edl, dissolve.localTime, env, compFrame, false);
      composite(surface.ctx, inSurface, dissolve.alpha, 'normal');
      run.compose.pool.release(inSurface);
    }
    const overlayEdl = env.compositionOverlayEdl(clip, run.edl, run.time);
    if (overlayEdl)
      drawFrame(
        surface.ctx,
        overlayEdl,
        sourceIn + (run.time - clip.timelineStart),
        env,
        compFrame,
        false,
      );
    drawPicture(ctx, surface.canvas, out, run.frame, { ...t, fit: 'contain' }, alpha);
    run.compose.pool.release(surface);
    return;
  }
  const picture = kind === 'image' ? env.image(clip.sourceFile) : env.frameOf(clip, sourceTime);
  if (!picture) return;
  const size = pictureSize(picture);
  const made = kind === 'video' ? cutoutOf(clip) : null;
  if (made && isPacked(made, size)) return drawCutout(ctx, picture, size, clip, t, alpha, run);
  drawPicture(ctx, picture, size, run.frame, t, alpha);
}

/** @param {any} ctx @param {import('./layers.js').Layer} layer @param {any} run */
export function drawClip(ctx, layer, run) {
  const clip = resolveClip(layer.clip, run.time);
  const t = resolveTransform(clip, clipProgress(clip, run.time));
  const fade = videoOpacity(layer.track, clip, run.time);
  const alpha = Math.max(0, Math.min(1, t.opacity * fade));
  if (!(alpha > 0)) return;
  const resolved = { ...layer, clip };
  const time = clipTime(clip, run.time, run.frame.fps);
  const effects = enabledEffects(clip.effects);
  if (!effects.length && !isBlended(clip.blendMode))
    return drawSource(ctx, resolved, t, alpha, time, run, false);
  const { pool } = run.compose;
  const surface = pool.acquire();
  drawSource(surface.ctx, resolved, t, 1, time, run, true);
  applyEffects(surface, effects, time, run.frame, run.compose);
  composite(ctx, surface, alpha, clip.blendMode);
  pool.release(surface);
}
