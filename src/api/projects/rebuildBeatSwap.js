/**
 * Beat-swap rebuild — reads the Pool and Audio tracks of a composition's
 * EDL, applies the composition's params, and writes a fresh Cuts track.
 * Called by `POST /projects/:id/compositions/:cid/rebuild`.
 * @module api/projects/rebuildBeatSwap
 */

import { randomUUID } from 'node:crypto';
import { readSidecar } from '../lib/sidecar.js';
import { HttpError } from '../lib/httpErrors.js';
import { fromSavedDocument, toSavedDocument } from '#utils/edl/savedDocument.js';
import { createClip } from '#utils/edl/factory.js';
import { resolveBeatSwapParams } from '#utils/compositions/beatSwap.js';
import { readCompositionEdl, replaceCompositionEdl } from './compositions.js';

const POOL_TRACK = 'Pool';
const AUDIO_TRACK = 'Audio';
const CUTS_TRACK = 'Cuts';

/**
 * @param {any[]} tracks
 * @param {'video'|'audio'} type
 * @param {string} name
 * @returns {any|null}
 */
function findTrack(tracks, type, name) {
  return tracks.find((t) => t.type === type && t.name === name) ?? null;
}

/**
 * Build the beat grid from raw beat timestamps.
 * @param {number[]} beats - All beats in the audio file (seconds, ascending)
 * @param {number} sourceIn - Start of the audio clip's source window
 * @param {number} sourceOut - End of it
 * @param {number} every - 1 | 2 | 4
 * @param {number} totalDuration - How long the output should be (seconds)
 * @param {number} fps
 * @returns {number[]} Timeline times of each cut boundary, including start and end
 */
function buildGrid(beats, sourceIn, sourceOut, every, totalDuration, fps) {
  const inWindow = beats.filter((b) => b >= sourceIn - 1e-6 && b <= sourceOut + 1e-6);
  const strided = inWindow.filter((_, i) => i % every === 0);
  // Offset beats to timeline time (audio clip starts at timelineStart=0 in a composition)
  const offset = -sourceIn;
  const grid = strided.map((b) => Math.round((b + offset) * fps) / fps).filter((t) => t < totalDuration - 1e-6);
  if (!grid.length || grid[0] > 1e-6) grid.unshift(0);
  if (grid.at(-1) < totalDuration - 1e-6) grid.push(Math.round(totalDuration * fps) / fps);
  return grid;
}

/**
 * Cycle through pool clips in the requested order.
 * @param {any[]} poolClips
 * @param {number} index - Which cut we're on
 * @param {'sequence'|'ping-pong'|'random'} order
 * @param {number} seed
 * @returns {any}
 */
function pickPoolClip(poolClips, index, order, seed) {
  const n = poolClips.length;
  if (order === 'ping-pong') {
    const cycle = 2 * n - 2;
    const pos = cycle > 0 ? index % cycle : 0;
    return poolClips[pos < n ? pos : cycle - pos];
  }
  if (order === 'random') {
    // Deterministic shuffle via seeded LCG
    const shuffled = [...poolClips];
    let s = (seed || 0) + 1;
    for (let i = shuffled.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled[index % n];
  }
  return poolClips[index % n];
}

/**
 * Rebuild the Cuts track of a beat-swap composition.
 * @param {any} project
 * @param {string} compositionId
 * @returns {{ ok: boolean, clips: number, bpm: number|null }}
 */
export function rebuildBeatSwap(project, compositionId) {
  const entry = (project.compositions || []).find((c) => c.id === compositionId);
  if (!entry) throw new HttpError(404, 'Composition not found');
  if (entry.kind !== 'beat_swap') throw new HttpError(422, 'Composition is not a beat_swap');

  const params = resolveBeatSwapParams(entry.params || {});
  const fps = entry.fps || 30;

  // Read the current EDL
  const saved = readCompositionEdl(project, compositionId);
  const { edl } = fromSavedDocument(saved);
  const tracks = edl.tracks || [];

  // Find Pool and Audio tracks
  const poolTrack = findTrack(tracks, 'video', POOL_TRACK);
  const audioTrack = findTrack(tracks, 'audio', AUDIO_TRACK);

  if (!poolTrack || !poolTrack.clips?.length)
    throw new HttpError(422, 'Pool track is empty — drag clips onto the Pool track first');
  if (!audioTrack || !audioTrack.clips?.length)
    throw new HttpError(422, 'Audio track is empty — drop a music file onto the Audio track first');

  // Read beats from the audio clip's sidecar
  const audioClip = audioTrack.clips[0];
  const sidecar = readSidecar(audioClip.sourceFile);
  const beats = Array.isArray(sidecar?.beats)
    ? sidecar.beats.filter(Number.isFinite).sort((a, b) => a - b)
    : [];
  if (beats.length < 2)
    throw new HttpError(422, 'Audio file has no beat analysis — run beat analysis on it first');

  const bpm = Number(sidecar?.bpm) > 0 ? Number(sidecar.bpm) : null;
  const audioDuration = audioClip.sourceOut - audioClip.sourceIn;
  const totalDuration = Number(params.duration) > 0 ? Number(params.duration) : audioDuration;
  const every = Number(params.every) || 1;

  const grid = buildGrid(beats, audioClip.sourceIn, audioClip.sourceOut, every, totalDuration, fps);
  if (grid.length < 2)
    throw new HttpError(422, 'No beats found in the audio clip window — check sourceIn/sourceOut');

  const poolClips = poolTrack.clips;
  const order = /** @type {'sequence'|'ping-pong'|'random'} */ (String(params.order));
  const seed = Number(params.seed) || 0;
  const loop = Boolean(params.loop);
  const transition = String(params.transition);
  const transitionDuration = Number(params.transitionDuration) || 0.06;
  const stutterBeats = Number(params.stutterBeats) || 0;
  const stutterCount = Number(params.stutterCount) || 4;
  const holdLast = Boolean(params.holdLast);

  // Build cut list, expanding stutter beats
  /** @type {{ timelineStart: number, timelineEnd: number, poolIndex: number }[]} */
  const cuts = [];
  let poolIndex = 0;

  for (let i = 0; i < grid.length - 1; i++) {
    const start = grid[i];
    const end = grid[i + 1];

    // Stutter: subdivide this interval into stutterCount rapid cuts
    if (stutterBeats > 0 && i > 0 && i % stutterBeats === 0) {
      const subDur = (end - start) / stutterCount;
      for (let s = 0; s < stutterCount; s++) {
        cuts.push({
          timelineStart: Math.round((start + s * subDur) * fps) / fps,
          timelineEnd: Math.round((start + (s + 1) * subDur) * fps) / fps,
          poolIndex: poolIndex % (loop ? poolClips.length : Math.min(poolClips.length, poolIndex + 1)),
        });
        poolIndex++;
      }
    } else {
      cuts.push({ timelineStart: start, timelineEnd: end, poolIndex });
      poolIndex++;
    }
  }

  // If holdLast, extend the final cut to totalDuration
  if (holdLast && cuts.length) {
    cuts[cuts.length - 1].timelineEnd = Math.round(totalDuration * fps) / fps;
  }

  // If not looping and pool is exhausted, trim cuts
  const activeCuts = loop ? cuts : cuts.slice(0, poolClips.length);

  // Build EDL clips for the Cuts track
  const newCuts = activeCuts.map((cut, i) => {
    const src = pickPoolClip(poolClips, cut.poolIndex, order, seed);
    const duration = cut.timelineEnd - cut.timelineStart;
    const srcDuration = src.sourceOut - src.sourceIn;
    // Cycle source window through the clip on repeated uses
    const cycleOffset = Math.floor(cut.poolIndex / poolClips.length) * duration;
    const sourceIn = srcDuration > 0 ? (src.sourceIn + cycleOffset) % srcDuration : 0;
    const sourceOut = sourceIn + duration;

    const fadeIn = i > 0 && transition !== 'cut' ? Math.min(transitionDuration, duration / 2) : 0;
    const fadeOut = i < activeCuts.length - 1 && transition !== 'cut' ? Math.min(transitionDuration, duration / 2) : 0;

    return createClip({
      clipId: `bs_${randomUUID().replace(/-/g, '').slice(0, 10)}`,
      sourceFile: src.sourceFile,
      sourceIn: Math.round(sourceIn * fps) / fps,
      sourceOut: Math.round(sourceOut * fps) / fps,
      timelineStart: cut.timelineStart,
      timelineEnd: cut.timelineEnd,
      fadeIn,
      fadeOut,
      ...(transition === 'flash' && { color: '#ffffff' }),
      ...(transition === 'dip' && { color: '#000000' }),
    });
  });

  // Find or create the Cuts track (video index 0, Pool moves to index 1)
  let cutsTrack = findTrack(tracks, 'video', CUTS_TRACK);
  if (!cutsTrack) {
    // Insert Cuts at video index 0, bump Pool to index 1
    if (poolTrack) poolTrack.index = 1;
    cutsTrack = { trackId: `tr_cuts_${compositionId}`, type: 'video', index: 0, name: CUTS_TRACK, clips: [], muted: false, solo: false, locked: false, opacity: 1 };
    tracks.push(cutsTrack);
  }
  cutsTrack.clips = newCuts;

  // Sort tracks: video by index, then audio
  tracks.sort((a, b) => (a.type === b.type ? a.index - b.index : a.type === 'video' ? -1 : 1));

  const rebuilt = toSavedDocument({ ...edl, tracks });
  replaceCompositionEdl(project, compositionId, rebuilt);

  return { ok: true, clips: newCuts.length, bpm };
}
