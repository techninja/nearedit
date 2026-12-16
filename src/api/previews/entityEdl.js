/**
 * EDL builders and source collection for entity rendering.
 * @module api/previews/entityEdl
 */

import { describeSource } from '../render/sources.js';
import { readSidecar } from '../lib/sidecar.js';
import { readCompositionEdl } from '../projects/compositions.js';

/**
 * Collect sources from a composition and its beat-swap pool slots.
 * @param {any} project
 * @param {string} compositionId
 * @param {Map<string, any>} sources
 */
export function collectCompSources(project, compositionId, sources) {
  const comp = (project.compositions || []).find((c) => c.id === compositionId);
  if (!comp) return;
  const ids = [comp.id];
  if (comp.kind === 'beat_swap') {
    for (const slot of comp.params?.pool || []) ids.push(slot.compositionId);
  }
  for (const id of ids) {
    try {
      const edl = readCompositionEdl(project, id);
      for (const track of edl?.tracks || []) {
        for (const clip of track.clips || []) {
          const file = clip.sourceFile;
          if (file && !sources.has(file)) {
            const sidecar = readSidecar(file);
            if (sidecar) sources.set(file, describeSource(sidecar));
          }
        }
      }
    } catch {
      /* missing composition — skip */
    }
  }
}

/**
 * Minimal single-clip EDL for isolated rendering of non-composition clips.
 * @param {any} clip @param {any} track @param {any} project @param {number} fps
 * @returns {any}
 */
export function singleClipEdl(clip, track, project, fps) {
  const duration = clip.timelineEnd - clip.timelineStart;
  const sourceIn = Math.max(0, clip.sourceIn || 0);
  const isolated = {
    ...clip,
    timelineStart: 0,
    timelineEnd: duration,
    sourceIn,
    sourceOut: sourceIn + duration,
  };
  return {
    fps,
    resolution: project.resolution || '1920x1080',
    tracks: [{ ...track, clips: [isolated] }],
    compositions: project.compositions || [],
  };
}

/**
 * Solo-track EDL from the adaptation for composition clip rendering.
 * Keeps audio tracks (beat-swap needs them) but strips all other video
 * tracks so layers above don't bleed into the entity frame.
 * @param {any} clip @param {any} track @param {any} adaptationEdl
 * @returns {any}
 */
export function soloTrackEdl(clip, track, adaptationEdl) {
  const audioTracks = (adaptationEdl.tracks || []).filter((t) => t.type === 'audio');
  return { ...adaptationEdl, tracks: [{ ...track, clips: [clip] }, ...audioTracks] };
}
