/**
 * Collect visible footage and still layers for a preview frame.
 * Extracted from preview-stream-render.js to keep each module under the line limit.
 * Server-side only.
 * @module api/preview-stream-footage
 */

import { decodeArgs } from './render/canvas/decodeArgs.js';
import { decodeSize } from './render/canvas/sizes.js';
import { createTiming } from './render/timing.js';
import { proxySourceInfo } from './preview-stream-proxy.js';
import { layersAt } from '#utils/compose/layers.js';
import { parseResolution } from '#utils/edl/factory.js';

/** Set DEBUG=preview to get per-frame server logs. */
const DEBUG = process.env.DEBUG?.includes('preview');
const log = (...args) => {
  if (DEBUG) console.log('[preview-stream]', ...args);
};

/**
 * Recursively collect all footage layers visible at `time` in `edl`,
 * using `env.compositionEdl` to resolve compositions — the same function
 * the compositor calls, so beat-swap slot selection is consistent.
 * @param {any} edl
 * @param {number} time
 * @param {any} env
 * @param {Map<string, any>} sources
 * @param {{ width: number, height: number }} out
 * @param {Map<string, string>} proxies
 * @param {number} [depth]
 * @returns {{ clipId: string, sourceFile: string, size: any, sourceTime: number, args: string[] }[]}
 */
export function collectFootage(edl, time, env, sources, out, proxies, depth = 0) {
  if (depth > 4) return [];
  const fps = edl.fps || 30;
  const frameTiming = createTiming(edl, { start: time, end: time + 1 / fps });
  const frame = parseResolution(edl.resolution);
  const ctx = { timing: frameTiming, frame, preset: { scaleFlags: 'bicubic' } };
  const items = [];

  for (const layer of layersAt(edl, time)) {
    const { clip, kind, sourceTime } = layer;
    if (kind === 'video') {
      const file = clip.sourceFile;
      if (!file || !sources.has(file)) continue;
      const source = sources.get(file);
      if (!source?.hasVideo) continue;
      const proxyFile = proxies.get(file);
      const decodeFile = proxyFile || file;
      const decodeSource = proxyFile ? proxySourceInfo() : source;
      const size = decodeSize(clip, decodeSource, frame, out);
      items.push({
        clipId: clip.clipId,
        sourceFile: decodeFile,
        size,
        sourceTime,
        args: decodeArgs(decodeFile, { seek: sourceTime, count: 1 }, size, decodeSource, ctx),
      });
    } else if (kind === 'composition') {
      const compEdl = env.compositionEdl(clip, edl, time);
      if (!compEdl) {
        log(
          `collectFootage: compositionEdl null for ${clip.composition?.compositionId} at t=${time.toFixed(3)}`,
        );
        continue;
      }
      const localTime = compEdl._localTime ?? (clip.sourceIn || 0) + (time - clip.timelineStart);
      log(
        `comp=${clip.composition?.compositionId?.slice(0, 12)} localTime=${localTime.toFixed(3)}`,
      );
      items.push(...collectFootage(compEdl, localTime, env, sources, out, proxies, depth + 1));
      const dissolve = env.compositionDissolve?.(clip, edl, time);
      if (dissolve?.edl)
        items.push(
          ...collectFootage(
            dissolve.edl,
            dissolve.localTime,
            env,
            sources,
            out,
            proxies,
            depth + 1,
          ),
        );
    }
  }
  return items;
}

/**
 * Recursively collect still image paths visible at `time`, following compositions.
 * @param {any} edl
 * @param {number} time
 * @param {any} env
 * @param {string[]} out
 * @param {number} [depth]
 */
export function collectStills(edl, time, env, out, depth = 0) {
  if (depth > 4) return;
  for (const layer of layersAt(edl, time)) {
    const { clip, kind } = layer;
    if (kind === 'image' && clip.sourceFile) out.push(clip.sourceFile);
    if (kind === 'composition') {
      const compEdl = env.compositionEdl(clip, edl, time);
      if (!compEdl) continue;
      const localTime = compEdl._localTime ?? (clip.sourceIn || 0) + (time - clip.timelineStart);
      collectStills(compEdl, localTime, env, out, depth + 1);
    }
  }
}
