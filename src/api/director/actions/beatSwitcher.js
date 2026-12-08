/**
 * `beat_switcher` — fill a composition's video track with clips cycled on
 * beat boundaries. The audio file's sidecar supplies the beat timestamps;
 * clips are trimmed to each beat interval and cycled through the pool in
 * order. The result is an ordinary timeline: every clip is editable and
 * the beat grid is just how the cuts were placed.
 *
 * Params:
 *   audioFile  — absolute path to the audio file whose beats to use
 *   clips      — JSON array of absolute paths to the video/image clips
 *   every      — 1 | 2 | 4  (cut on every beat, every 2nd, every bar)
 *   duration   — total length in seconds (defaults to audio file duration)
 *
 * Reference: docs/app-spec/COMPOSITIONS.md § Beat-switcher composition
 * @module api/director/actions/beatSwitcher
 */

import { randomUUID } from 'node:crypto';
import { createClip } from '#utils/edl/factory.js';
import { readSidecar } from '../../lib/sidecar.js';
import { DirectorError } from '../errors.js';
import { docTracks, inPlaceResult, mediaLookup } from '../inplace/doc.js';

/**
 * @param {import('../pipeline.js').ActionContext} ctx
 * @returns {import('../result.js').DirectorResult}
 */
export function beatSwitcher(ctx) {
  const { directive, format, edl } = ctx;
  const { params } = directive;
  const { fps } = format;

  // --- resolve audio file and its beats ---
  const audioFile = String(params.audioFile || '');
  if (!audioFile) throw new DirectorError('audioFile is required', { status: 422 });

  const lookup = mediaLookup(ctx.media);
  const audioInfo = lookup(audioFile);
  if (!audioInfo)
    throw new DirectorError(`Audio file not found in project: ${audioFile}`, { status: 422 });

  // beats from MediaInfo (already normalised by toMediaInfo)
  let beats = audioInfo.beats;
  if (!beats || beats.length < 2) {
    // fall back to raw sidecar in case gatherMedia was skipped
    const sidecar = readSidecar(audioFile);
    beats = Array.isArray(sidecar?.beats)
      ? sidecar.beats.filter(Number.isFinite).sort((a, b) => a - b)
      : [];
  }
  if (beats.length < 2)
    throw new DirectorError(
      `${audioInfo.filename} has no beat analysis — run beat analysis first`,
      { status: 422 },
    );

  // --- resolve clip pool ---
  const rawClips = (() => {
    try {
      return JSON.parse(String(params.clips || '[]'));
    } catch {
      return [];
    }
  })();
  if (!Array.isArray(rawClips) || rawClips.length === 0)
    throw new DirectorError('clips is required — provide at least one file path', { status: 422 });

  const pool = rawClips.map((p) => {
    const info = lookup(String(p));
    if (!info) throw new DirectorError(`Clip not found in project: ${p}`, { status: 422 });
    return info;
  });

  // --- build beat grid ---
  const every = Math.max(1, Number(params.every) || 1);
  const audioDuration = audioInfo.duration ?? beats.at(-1);
  const totalDuration = Number(params.duration) > 0 ? Number(params.duration) : audioDuration;

  const grid = beats.filter((_, i) => i % every === 0).filter((b) => b < totalDuration);
  // ensure we end at totalDuration
  if (!grid.length || grid.at(-1) < totalDuration - 1e-6) grid.push(totalDuration);

  // --- build clips on the video track ---
  const tracks = docTracks(edl);
  let videoTrack = tracks.find((t) => t.type === 'video' && t.index === 0);
  if (!videoTrack) {
    videoTrack = { type: 'video', index: 0, name: 'Video 1', clips: [] };
    tracks.unshift(videoTrack);
  }
  videoTrack.clips = [];

  for (let i = 0; i < grid.length - 1; i++) {
    const timelineStart = grid[i];
    const timelineEnd = grid[i + 1];
    const duration = timelineEnd - timelineStart;
    const media = pool[i % pool.length];

    // sourceIn cycles through the clip so repeated uses show different parts
    const mediaDuration = media.duration ?? duration;
    const cycleOffset = Math.floor(i / pool.length) * duration;
    const sourceIn = mediaDuration > 0 ? cycleOffset % mediaDuration : 0;
    const sourceOut = sourceIn + duration;

    videoTrack.clips.push(
      createClip({
        clipId: `comp_${randomUUID().replace(/-/g, '').slice(0, 10)}`,
        sourceFile: media.filePath,
        sourceIn: Math.round(sourceIn * fps) / fps,
        sourceOut: Math.round(sourceOut * fps) / fps,
        timelineStart: Math.round(timelineStart * fps) / fps,
        timelineEnd: Math.round(timelineEnd * fps) / fps,
      }),
    );
  }

  const bpm = audioInfo.bpm ? `${Math.round(audioInfo.bpm)} BPM` : 'the beat';
  const everyLabel = every === 1 ? 'every beat' : every === 2 ? 'every 2nd beat' : 'every bar';
  const summary = `Beat switcher: ${videoTrack.clips.length} clips from ${pool.length} source${pool.length === 1 ? '' : 's'} on ${bpm}, ${everyLabel}`;
  const notes = [
    `Audio: ${audioInfo.filename} (${bpm})`,
    `${videoTrack.clips.length} clips placed on ${grid.length - 1} beat intervals (${everyLabel}).`,
    'Each clip is editable — the beat grid is just how the cuts were placed.',
  ];

  return inPlaceResult(ctx, tracks, summary, notes);
}
