/**
 * Media collection helpers for canvas segment planning.
 * Pure — no I/O.
 * @module api/render/canvas/planMedia
 */

import { layerKind } from '#utils/compose/layers.js';
import { requirements } from '#utils/compose/requirements.js';
import { cutoutState } from '#utils/cutout/index.js';
import { activeTracks } from '#utils/edl/query.js';
import { parseResolution } from '#utils/edl/factory.js';
import { clipWindow, createTiming, snapTrack } from '../timing.js';
import { cutoutDecodeArgs, decodeArgs, stillArgs } from './decodeArgs.js';
import { decodeSize } from './sizes.js';

/**
 * @typedef {import('./plan.js').Footage} Footage
 * @typedef {import('./plan.js').Still} Still
 */

/**
 * Collect footage for inner video clips of a composition EDL.
 * @param {any} compEdl @param {any} outerClip
 * @param {import('../videoGraph.js').GraphContext} ctx
 * @param {(file: string) => boolean} probed
 * @param {Footage[]} footage @param {Map<string, Still>} stills
 */
export function collectCompositionMedia(compEdl, outerClip, ctx, probed, footage, stills) {
  const compOut = parseResolution(compEdl.resolution);
  const compTiming = createTiming(compEdl);
  const outerSourceIn = Math.max(0, outerClip.sourceIn ?? 0);
  const toOuter = (localFrame) =>
    Math.round(
      (localFrame / compTiming.fps - outerSourceIn + outerClip.timelineStart) * ctx.timing.fps,
    );
  for (const track of activeTracks(compEdl.tracks || [], 'video')) {
    const snapped = snapTrack(track, compTiming);
    for (const clip of snapped.clips || []) {
      const kind = layerKind(clip, track);
      if (kind !== 'video' && kind !== 'image') continue;
      const file = clip.sourceFile;
      if (!file || !probed(file)) continue;
      const source = ctx.source(file);
      if (!source?.hasVideo) continue;
      const size = decodeSize(clip, source, ctx.frame, compOut);
      if (kind === 'video') {
        const window = clipWindow(clip, compTiming);
        if (!window || footage.find((f) => f.clipId === clip.clipId)) continue;
        const outerFirst = Math.max(toOuter(window.first), ctx.timing.startFrame);
        const outerLast = Math.min(toOuter(window.last), ctx.timing.endFrame);
        if (outerLast <= outerFirst) continue;
        footage.push({
          clipId: clip.clipId,
          file,
          first: outerFirst,
          count: outerLast - outerFirst,
          ...size,
          args: decodeArgs(file, window, size, source, ctx),
        });
      } else if (size.width < source.width && !(stills.get(file)?.width >= size.width)) {
        stills.set(file, { file, ...size, args: stillArgs(file, size, source, ctx) });
      }
    }
  }
}

/**
 * @param {any} clip @param {import('../videoGraph.js').GraphContext} ctx
 * @param {{ width: number, height: number }} out
 * @returns {Footage}
 */
export function cutoutFootage(clip, ctx, out) {
  const { made } = clip.cutout;
  const packed = ctx.source(made.file);
  const picture = { width: packed.width / 2, height: packed.height };
  const size = decodeSize(clip, picture, ctx.frame, out);
  const { first, count, seek } = clipWindow(clip, ctx.timing);
  const window = { count, seek: Math.max(0, seek - made.start) };
  const args = cutoutDecodeArgs(made.file, window, size, packed, ctx);
  return {
    clipId: clip.clipId,
    file: made.file,
    first,
    count,
    width: size.width * 2,
    height: size.height,
    args,
  };
}

/**
 * @param {any[]} tracks @param {import('../videoGraph.js').GraphContext} ctx
 * @param {{ width: number, height: number }} out
 * @param {(file: string) => boolean} probed
 * @param {import('#utils/compose/host.js').HostEnv} [env]
 * @returns {{ footage: Footage[], stills: Still[], images: string[] }}
 */
export function segmentMedia(tracks, ctx, out, probed, env) {
  /** @type {Footage[]} */ const footage = [];
  /** @type {Map<string, Still>} */ const stills = new Map();
  const shown = [];
  for (const track of activeTracks(tracks, 'video')) {
    const clips = track.clips.filter((clip) => clipWindow(clip, ctx.timing));
    shown.push({ ...track, clips });
    for (const clip of clips) {
      const kind = layerKind(clip, track);
      const file = clip.sourceFile;
      const matted = kind === 'video' && cutoutState(clip, ctx.timing.fps) === 'ready';
      if (matted && probed(clip.cutout.made.file)) {
        footage.push(cutoutFootage(clip, ctx, out));
        continue;
      }
      if (kind === 'composition' && env) {
        const seen = new Set();
        for (let t = clip.timelineStart; t <= clip.timelineEnd + 0.5; t += 0.5) {
          const compEdl = env.compositionEdl(clip, { tracks }, Math.min(t, clip.timelineEnd));
          if (!compEdl || seen.has(compEdl)) continue;
          seen.add(compEdl);
          collectCompositionMedia(compEdl, clip, ctx, probed, footage, stills);
          shown.push(...(compEdl.tracks || []));
        }
        continue;
      }
      const wanted = kind === 'video' || (kind === 'image' && probed(file));
      const source = wanted ? ctx.source(file) : null;
      if (!source?.hasVideo) continue;
      const size = decodeSize(clip, source, ctx.frame, out);
      if (kind === 'video') {
        const window = clipWindow(clip, ctx.timing);
        footage.push({
          clipId: clip.clipId,
          file,
          first: window.first,
          count: window.count,
          ...size,
          args: decodeArgs(file, window, size, source, ctx),
        });
      } else if (size.width < source.width && !(stills.get(file)?.width >= size.width)) {
        stills.set(file, { file, ...size, args: stillArgs(file, size, source, ctx) });
      }
    }
  }
  return { footage, stills: [...stills.values()], images: requirements({ tracks: shown }).images };
}
