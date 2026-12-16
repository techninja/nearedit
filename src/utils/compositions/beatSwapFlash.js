/**
 * Runtime flash/dip/dissolve overlay for beat-swap compositions.
 * @module utils/compositions/beatSwapFlash
 */

import { resolveBeatSwapParams } from './beatSwap.js';
import { beatSwapSlotAt } from './beatSwapSlot.js';
import { localBeatTimes, flashAlpha } from './beatSwapTimes.js';
import { flashEdl } from './flashEdl.js';

/**
 * Synthesise a flash/dip overlay EDL for the current moment, or null if none active.
 * @param {any} clip @param {any} compEntry @param {any} doc
 * @param {number} time @param {(path: string) => number[]} beatsOf
 * @returns {any|null}
 */
export function flashOverlayEdl(clip, compEntry, doc, time, beatsOf) {
  const params = resolveBeatSwapParams(compEntry?.params);
  const transition = String(params.transition);
  if (transition !== 'flash' && transition !== 'dip') return null;

  const td = Number(params.transitionDuration) || 0.06;
  const every = Number(params.every) || 1;
  const beats = localBeatTimes(clip, doc, beatsOf).filter((_, i) => i % every === 0);
  const sourceIn = Math.max(0, clip.sourceIn ?? 0);
  const outerLocalTime = sourceIn + (time - (clip.timelineStart ?? 0));

  let alpha = 0;
  for (const b of beats) {
    const a = flashAlpha(outerLocalTime, b, td / 2);
    if (a > alpha) alpha = a;
  }
  if (!(alpha > 0)) return null;

  return flashEdl(
    transition === 'flash' ? '#ffffff' : '#000000',
    alpha,
    outerLocalTime,
    compEntry.resolution,
  );
}

/**
 * For dissolve transitions: returns incoming slot EDL + localTime + alpha
 * when within `transitionDuration` of a beat boundary, otherwise null.
 * @param {any} clip @param {any} compEntry @param {any} doc @param {number} time
 * @param {(path: string) => number[]} beatsOf
 * @param {(compositionId: string) => any} getEdl
 * @returns {{ edl: any, localTime: number, alpha: number } | null}
 */
export function dissolveTransition(clip, compEntry, doc, time, beatsOf, getEdl) {
  const params = resolveBeatSwapParams(compEntry?.params);
  if (String(params.transition) !== 'dissolve') return null;

  const td = Number(params.transitionDuration) || 0.06;
  const every = Number(params.every) || 1;
  const beats = localBeatTimes(clip, doc, beatsOf).filter((_, i) => i % every === 0);
  const sourceIn = Math.max(0, clip.sourceIn ?? 0);
  const outerLocalTime = sourceIn + (time - (clip.timelineStart ?? 0));

  const beatLocal = beats.find((b) => b > outerLocalTime && b - outerLocalTime <= td);
  if (beatLocal === undefined) return null;

  const alpha = 1 - (beatLocal - outerLocalTime) / td;
  if (!(alpha > 0)) return null;

  const beatParentTime = clip.timelineStart + (beatLocal - sourceIn);
  const incoming = beatSwapSlotAt(clip, compEntry, doc, beatParentTime + 0.001, beatsOf);
  if (!incoming) return null;

  const edl = getEdl(incoming.compositionId);
  if (!edl) return null;

  return { edl, localTime: incoming.localTime, alpha };
}
