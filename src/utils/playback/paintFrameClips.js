/**
 * Collect inner video clips from composition EDLs for video pool management.
 * @module utils/playback/paintFrameClips
 */

import { beatSwapSlotAt } from '#utils/compositions/beatSwapSlot.js';
import { beatsOf } from '#utils/timeline/beats.js';

/**
 * Video clips inside composition EDLs active at `time` (plus `lookahead` seconds).
 * @param {any} doc
 * @param {number} time
 * @param {number} lookahead
 * @param {Map<string, any>} compEntries
 * @param {Map<string, any>} compEdls
 * @param {(projectId: string, compositionId: string) => void} fetchEdl
 * @returns {{ clip: any, localTime: number, active: boolean }[]}
 */
export function compositionClips(doc, time, lookahead, compEntries, compEdls, fetchEdl) {
  const result = [];
  for (const track of doc.tracks || []) {
    if (track.muted) continue;
    for (const clip of track.clips || []) {
      if (!clip.composition?.compositionId) continue;
      if (time >= clip.timelineEnd || time < clip.timelineStart - lookahead) continue;
      const active = time >= clip.timelineStart;
      const { projectId, compositionId } = clip.composition;
      const compEntry = compEntries.get(projectId)?.get(compositionId);
      if (!compEntry) continue;
      const sampleTimes = [time];
      if (lookahead > 0 && compEntry.kind === 'beat_swap') {
        for (let t = time + 0.1; t < time + lookahead; t += 0.1) sampleTimes.push(t);
      }
      const seen = new Set();
      for (const sampleTime of sampleTimes) {
        const slot =
          compEntry.kind === 'beat_swap'
            ? beatSwapSlotAt(clip, compEntry, doc, sampleTime, beatsOf)
            : {
                compositionId,
                localTime: Math.max(0, clip.sourceIn ?? 0) + (sampleTime - clip.timelineStart),
              };
        if (!slot || seen.has(slot.compositionId)) continue;
        seen.add(slot.compositionId);
        fetchEdl(projectId, slot.compositionId);
        const slotEdl = compEdls.get(slot.compositionId);
        if (!slotEdl) continue;
        for (const innerTrack of slotEdl.tracks || []) {
          if (innerTrack.type !== 'video' || innerTrack.muted) continue;
          for (const innerClip of innerTrack.clips || []) {
            if (slot.localTime >= innerClip.timelineEnd || !innerClip.sourceFile) continue;
            const seekTime = Math.max(slot.localTime, innerClip.timelineStart);
            result.push({
              clip: innerClip,
              localTime: seekTime,
              active: active && sampleTime === time && slot.localTime >= innerClip.timelineStart,
            });
          }
        }
      }
    }
  }
  return result;
}
