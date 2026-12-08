/**
 * Beat-swap rebuild — reads the Pool and Audio tracks of a composition's
 * EDL, applies the composition's params, and writes a fresh Cuts track.
 * Called by `POST /projects/:id/compositions/:cid/rebuild`.
 * @module api/projects/rebuildBeatSwap
 */

import { readSidecar } from '../lib/sidecar.js';
import { HttpError } from '../lib/httpErrors.js';
import { fromSavedDocument, toSavedDocument } from '#utils/edl/savedDocument.js';
import { resolveBeatSwapParams } from '#utils/compositions/beatSwap.js';
import { readCompositionEdl, replaceCompositionEdl } from './compositions.js';
import { buildGrid, buildCuts, buildFlashClips } from './beatSwapGrid.js';

const POOL_TRACK = 'Pool';
const AUDIO_TRACK = 'Audio';
const CUTS_TRACK = 'Cuts';
const FLASH_TRACK = 'Flash';

/** @param {any[]} tracks @param {'video'|'audio'} type @param {string} name @returns {any|null} */
function findTrack(tracks, type, name) {
  return tracks.find((t) => t.type === type && t.name === name) ?? null;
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

  const saved = readCompositionEdl(project, compositionId);
  const { edl } = fromSavedDocument(saved);
  const tracks = edl.tracks || [];

  const poolTrack = findTrack(tracks, 'video', POOL_TRACK);
  const audioTrack = findTrack(tracks, 'audio', AUDIO_TRACK);

  if (!poolTrack?.clips?.length)
    throw new HttpError(422, 'Pool track is empty — drag clips onto the Pool track first');
  if (!audioTrack?.clips?.length)
    throw new HttpError(422, 'Audio track is empty — drop a music file onto the Audio track first');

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

  const transition = String(params.transition);
  const transitionDuration = Number(params.transitionDuration) || 0.06;

  const newCuts = buildCuts(grid, poolTrack.clips, {
    order: String(params.order),
    seed: Number(params.seed) || 0,
    loop: Boolean(params.loop),
    transition,
    transitionDuration,
    stutterBeats: Number(params.stutterBeats) || 0,
    stutterCount: Number(params.stutterCount) || 4,
    holdLast: Boolean(params.holdLast),
    totalDuration,
    fps,
  });

  const flashColor = transition === 'flash' ? '#ffffff' : transition === 'dip' ? '#000000' : null;
  const newFlash = buildFlashClips(grid, flashColor, transitionDuration, fps);

  let cutsTrack = findTrack(tracks, 'video', CUTS_TRACK);
  if (!cutsTrack) {
    if (poolTrack) poolTrack.index = 1;
    cutsTrack = {
      trackId: `tr_cuts_${compositionId}`,
      type: 'video',
      index: 0,
      name: CUTS_TRACK,
      clips: [],
      muted: false,
      solo: false,
      locked: false,
      opacity: 1,
    };
    tracks.push(cutsTrack);
  }
  cutsTrack.clips = newCuts;

  let flashTrack = findTrack(tracks, 'video', FLASH_TRACK);
  if (newFlash.length) {
    if (!flashTrack) {
      flashTrack = {
        trackId: `tr_flash_${compositionId}`,
        type: 'video',
        index: -1,
        name: FLASH_TRACK,
        clips: [],
        muted: false,
        solo: false,
        locked: false,
        opacity: 1,
      };
      tracks.push(flashTrack);
    }
    flashTrack.clips = newFlash;
  } else if (flashTrack) {
    flashTrack.clips = [];
  }

  tracks.sort((a, b) => (a.type === b.type ? a.index - b.index : a.type === 'video' ? -1 : 1));

  replaceCompositionEdl(project, compositionId, toSavedDocument({ ...edl, tracks }));
  return { ok: true, clips: newCuts.length, bpm };
}
