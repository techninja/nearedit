/**
 * EDL cache and debug overlay helpers for the preview painter.
 * @module utils/playback/paintFrameEdls
 */

import { beatSwapSlotAt } from '#utils/compositions/beatSwapSlot.js';
import { beatsOf } from '#utils/timeline/beats.js';

/**
 * Create the EDL + entries cache and fetch helpers.
 * @param {() => void} onArrive
 * @param {string} projectId - Bound project ID (passed per-call)
 * @returns {{
 *   compEdls: Map<string, any>,
 *   compEntries: Map<string, any>,
 *   fetchEdl: (projectId: string, compositionId: string) => void,
 *   fetchEntries: (projectId: string) => void,
 * }}
 */
export function createEdlCache(onArrive) {
  /** @type {Map<string, any>} compositionId → edl or null while loading */
  const compEdls = new Map();
  /** @type {Map<string, any>} projectId → Map<compositionId, entry> */
  const compEntries = new Map();

  /**
   *
   */
  function fetchEdl(projectId, compositionId) {
    if (compEdls.has(compositionId)) return;
    compEdls.set(compositionId, null);
    fetch(
      `/api/projects/${encodeURIComponent(projectId)}/compositions/${encodeURIComponent(compositionId)}/edl`,
    )
      .then((r) => r.json())
      .then((edl) => {
        compEdls.set(compositionId, edl);
        onArrive();
      })
      .catch(() => compEdls.set(compositionId, null));
  }

  /**
   *
   */
  function fetchEntries(projectId) {
    if (compEntries.has(projectId)) return;
    compEntries.set(projectId, null);
    fetch(`/api/projects/${encodeURIComponent(projectId)}/compositions`)
      .then((r) => r.json())
      .then((body) => {
        const list = Array.isArray(body) ? body : body.data || [];
        const map = new Map(list.map((c) => [c.id, c]));
        compEntries.set(projectId, map);
        for (const entry of list) {
          if (entry.kind !== 'beat_swap') continue;
          for (const slot of entry.params?.pool || []) {
            if (slot.compositionId) fetchEdl(projectId, slot.compositionId);
          }
        }
        onArrive();
      })
      .catch(() => compEntries.set(projectId, null));
  }

  return { compEdls, compEntries, fetchEdl, fetchEntries };
}

/**
 * Draw a debug overlay for all beat-swap clips visible at `time`.
 * @param {any} ctx
 * @param {any} doc
 * @param {number} time
 * @param {Map<string, any>} compEntries
 * @param {Map<string, any>} compEdls
 * @param {(clip: any, compEntry: any, doc: any, time: number) => any} getOverlayEdl
 */
export function paintBeatSwapDebug(ctx, doc, time, compEntries, compEdls, getOverlayEdl) {
  for (const track of doc.tracks || []) {
    for (const clip of track.clips || []) {
      if (!clip.composition?.compositionId) continue;
      if (time < clip.timelineStart || time >= clip.timelineEnd) continue;
      const { projectId, compositionId } = clip.composition;
      const projectEntries = compEntries.get(projectId);
      const compEntry = projectEntries?.get(compositionId);
      if (compEntry?.kind !== 'beat_swap') continue;

      const slot = beatSwapSlotAt(clip, compEntry, doc, time, beatsOf);
      const slotEdl = slot ? compEdls.get(slot.compositionId) : null;
      const pool = compEntry.params?.pool || [];
      const slotIdx = slot ? pool.findIndex((s) => s.compositionId === slot.compositionId) : -1;
      const overlayEdl = getOverlayEdl(clip, doc, time);
      const flashAlphaNow = overlayEdl?.tracks?.[0]?.clips?.[0]?.opacity ?? 0;

      const beats = [];
      for (const t of doc.tracks || []) {
        if (t.type !== 'audio' || t.muted) continue;
        for (const c of t.clips || []) {
          if (!c.sourceFile) continue;
          for (const b of beatsOf(c.sourceFile)) {
            const tl = c.timelineStart + (b - c.sourceIn);
            if (tl >= clip.timelineStart && tl < clip.timelineEnd) beats.push(tl);
          }
        }
      }
      beats.sort((a, b) => a - b);
      const beatIdx = beats.findLastIndex((t) => t <= time);
      const sourceIn = Math.max(0, clip.sourceIn ?? 0);

      const lines = [
        `t=${time.toFixed(3)}s  clip=[${clip.timelineStart.toFixed(2)}, ${clip.timelineEnd.toFixed(2)}]  sourceIn=${(clip.sourceIn ?? 0).toFixed(3)}`,
        `outerLocalTime=${(sourceIn + (time - clip.timelineStart)).toFixed(3)}  slotLocalTime=${slot?.localTime?.toFixed(3) ?? 'n/a'}`,
        `entries: ${projectEntries ? 'loaded' : 'loading'}  compEntry: ${compEntry ? compEntry.kind : 'null'}`,
        `slotId: ${slot?.compositionId?.slice(-8) || 'null'}  slotIdx: ${slotIdx}/${pool.length}  slotEdl: ${slotEdl ? 'loaded' : slot ? 'loading' : 'no slot'}`,
        `transition: ${compEntry.params?.transition ?? 'cut'}  td: ${compEntry.params?.transitionDuration ?? 0.06}s  flashAlpha: ${flashAlphaNow.toFixed(3)}`,
        `beats in clip: ${beats.length}  beatIdx: ${beatIdx}  nextBeat: ${beats[beatIdx + 1]?.toFixed(3) ?? 'none'}`,
      ];

      const x = 12,
        y = 12,
        lh = 18,
        pad = 8,
        w = 560,
        h = lines.length * lh + pad * 2;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(x - pad, y - pad, w, h);
      ctx.font = '13px monospace';
      ctx.fillStyle = '#0f0';
      lines.forEach((line, i) => ctx.fillText(line, x, y + i * lh + lh - 4));
      ctx.restore();
    }
  }
}
