/**
 * Narration as edits — a script becomes clips of generated speech
 * (docs/app-spec/SPEECH.md), one for each paragraph, laid end to end on an
 * audio track: changing a sentence then makes one paragraph out of date,
 * not the whole narration. The length of such a clip is a result — it
 * follows its take — so the clips that follow it closely on its track keep
 * their distance to it (`speechRun`). Isomorphic and pure.
 * @module utils/edl/speech
 */

import { isGeneratedClip } from '#utils/generate/block.js';
import { estimateSpeech, splitParagraphs } from '#utils/generate/speech.js';
import { insertGenerated } from './generated.js';
import { sortClips, tracksOfType } from './immutable.js';
import { findClip, timelineDuration } from './query.js';
import { newClipIds } from './selection.js';
import { EPS, finite, snap } from './time.js';
import { addTrack } from './trackOps.js';

/** @typedef {import('./types.js').Edl} Edl */
/** @typedef {import('./types.js').Clip} Clip */
/** @typedef {import('./types.js').Track} Track */

/** A narration clip that starts within this many seconds of the end of the
 *  one before it belongs to its run. */
export const RUN_GAP = 1;
/** What a track made for narration is called. */
export const NARRATION_TRACK = 'Narration';

/**
 * @param {{ generate?: any } | null | undefined} clip
 * @returns {boolean} True for a clip of generated speech
 */
export function isSpeechClip(clip) {
  return isGeneratedClip(clip) && clip.generate.kind === 'speech';
}

/**
 * The narration that follows a clip on its track without a real pause: the
 * speech clips after it, each starting within `RUN_GAP` of the end of the
 * one before. When the clip's length follows a new take, these move with
 * its end — paragraphs laid end to end stay end to end.
 * @param {Track} track
 * @param {Clip} clip - A clip of the track
 * @returns {string[]} Clip ids, in time order; none for a clip that is not speech
 */
export function speechRun(track, clip) {
  if (!isSpeechClip(clip)) return [];
  const ids = [];
  let end = clip.timelineEnd;
  for (const next of sortClips(track.clips)) {
    if (next.clipId === clip.clipId || next.timelineStart < end - EPS) continue;
    if (!isSpeechClip(next) || next.timelineStart - end > RUN_GAP + EPS) break;
    ids.push(next.clipId);
    end = next.timelineEnd;
  }
  return ids;
}

/**
 * The track a narration goes on: the one asked for; otherwise an audio
 * track with nothing from `time` on; otherwise a new one.
 * @param {Edl} edl
 * @param {string|undefined} trackId
 * @param {number} time
 * @returns {{ edl: Edl, track: Track, asked: boolean }}
 */
function narrationTrack(edl, trackId, time) {
  const lane = tracksOfType(edl, 'audio');
  const asked = lane.find((track) => track.trackId === trackId && !track.locked);
  if (asked) return { edl, track: asked, asked: true };
  const free = lane.find(
    (track) => !track.locked && track.clips.every((clip) => clip.timelineEnd <= time + EPS),
  );
  if (free) return { edl, track: free, asked: false };
  const doc = addTrack(edl, 'audio', { position: 'bottom', name: NARRATION_TRACK });
  return {
    edl: doc,
    track: /** @type {Track} */ (tracksOfType(doc, 'audio').at(-1)),
    asked: false,
  };
}

/**
 * @typedef {Object} InsertSpeechOptions
 * @property {string} [voice] - A voice of the engine (`GET /speech/voices`);
 *   '' lets the server use the engine's first
 * @property {number} [speed=1] - 0.5 … 2
 * @property {string} [engine] - '' lets the server choose (`SPEECH_PROVIDER`)
 * @property {number} [time] - Where the first paragraph starts. Default: the
 *   end of the track asked for, 0 on a track that was found or made
 * @property {string} [trackId] - An audio track. Default: an audio track with
 *   nothing from `time` on, or a new one called "Narration"
 * @property {number} [gap=0] - Seconds between two paragraphs, beyond the
 *   breath every take begins and ends with (at most `RUN_GAP`, so that the
 *   paragraphs stay a run)
 * @property {any[]} [takes] - Results to attach at once, one for each
 *   paragraph in order: the stand-ins `POST /generate/standin` made
 * @property {boolean} [ripple=false] - Open a gap on every track for each
 *   paragraph instead of overlapping what is there
 */

/**
 * Put a script on the timeline as narration: one clip of generated speech
 * for each paragraph (`splitParagraphs`), end to end. Each clip is as long
 * as its text takes at a reading speed (`estimateSpeech`) — or as its
 * stand-in, when one is given — until a take is attached and the clip
 * takes its length. Find the clips with `newClipIds(before, after)`.
 * @param {Edl} edl
 * @param {string} script
 * @param {InsertSpeechOptions} [opts]
 * @returns {Edl} The same document for a script that says nothing
 */
export function insertSpeech(edl, script, opts = {}) {
  const paragraphs = splitParagraphs(script);
  if (!paragraphs.length) return edl;
  const speed = finite(opts.speed, 1);
  const from = Number.isFinite(opts.time) ? Math.max(0, Number(opts.time)) : 0;
  const picked = narrationTrack(edl, opts.trackId, from);
  const { trackId } = picked.track;
  const gap = Math.min(RUN_GAP, Math.max(0, finite(opts.gap, 0)));
  let doc = picked.edl;
  let at = picked.asked && !Number.isFinite(opts.time) ? timelineDuration([picked.track]) : from;
  paragraphs.forEach((text, i) => {
    const take = Array.isArray(opts.takes) ? opts.takes[i] : undefined;
    const duration = take?.duration > 0 ? take.duration : estimateSpeech(text, speed);
    const spec = { kind: 'speech', text, voice: opts.voice, speed, engine: opts.engine };
    const before = doc;
    doc = insertGenerated(doc, spec, { time: at, duration, trackId, take, ripple: opts.ripple });
    const placed = findClip(doc, newClipIds(before, doc)[0])?.clip;
    at = snap(doc, (placed ? placed.timelineEnd : at + duration) + gap);
  });
  return doc;
}
