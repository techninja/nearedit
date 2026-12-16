/**
 * Putting a found picture on a timeline: on a track above the picture
 * that is there — so it covers the footage while the narration goes on —
 * for a few seconds, with a slow move over it whose direction changes from
 * one picture to the next. The clip carries the credit of its file
 * (`insertMedia`). Pure and isomorphic.
 * @module utils/stockUi/place
 */

import { intersects } from '#utils/edl/clipMath.js';
import { clipKind } from '#utils/edl/factory.js';
import { insertMedia, moveTrack, newClipIds, updateClip } from '#utils/edl/index.js';
import { addTrack, findClip, snap, tracksOfType } from '#utils/edl/index.js';
import { kenBurnsPreset, matchingPreset } from '#utils/inspector/kenBurns.js';

/** @typedef {import('#utils/edl/types.js').Edl} Edl */

/** How long a found picture shows, seconds: long enough for a slow move to read. */
export const STILL_SECONDS = 5;

/** Longest clip label taken from a picture's title, characters. */
const LABEL_CHARS = 60;

/** The slow moves, in the order they follow one another (`kenBurnsPreset` ids). */
export const MOVES = Object.freeze(['zoom-in', 'pan-left', 'zoom-out', 'pan-right']);

/**
 * @param {any} clip
 * @param {any} track
 * @returns {boolean} Footage or a still: what a found picture has to lie above
 */
const isPicture = (clip, track) => ['video', 'image'].includes(clipKind(clip, track));

/**
 * The stills of a timeline that move, in time order, each with its move.
 * @param {Edl} edl
 * @returns {{ start: number, move: string }[]} `move` is '' for a move that is none of `MOVES`
 */
function movingStills(edl) {
  return tracksOfType(edl, 'video')
    .flatMap((track) => track.clips.filter((clip) => clipKind(clip, track) === 'image'))
    .filter((clip) => clip.transform?.kenBurns?.enabled)
    .map((clip) => ({
      start: clip.timelineStart,
      move: matchingPreset(clip.transform.kenBurns, edl.resolution),
    }))
    .sort((a, b) => a.start - b.start);
}

/**
 * The move for a picture that starts at `time`: the one after its
 * neighbour before, and never the one of its neighbour after.
 * @param {Edl} edl
 * @param {number} time - Where the picture starts, seconds
 * @returns {string} One of `MOVES`
 */
export function nextMove(edl, time) {
  const stills = movingStills(edl);
  const before = stills.filter((still) => still.start < time - 1e-6);
  const after = stills.find((still) => still.start >= time - 1e-6);
  const last = MOVES.indexOf(before[before.length - 1]?.move);
  // After a move that is not one of these, the count keeps the order going.
  let index = (last >= 0 ? last + 1 : before.length) % MOVES.length;
  if (MOVES[index] === after?.move) index = (index + 1) % MOVES.length;
  return MOVES[index];
}

/**
 * The track a picture goes on: above every picture that shows during its
 * span, as low as there is room — and a new track right above that
 * picture when there is none. Where nothing shows, the lowest free track.
 * @param {Edl} edl
 * @param {{ timelineStart: number, timelineEnd: number }} span
 * @returns {{ edl: Edl, trackId: string }} The document, with a track added when one was needed
 */
export function trackAbovePicture(edl, span) {
  const lane = tracksOfType(edl, 'video');
  const covered = lane.findIndex((track) =>
    track.clips.some((clip) => isPicture(clip, track) && intersects(clip, span)),
  );
  const above = covered < 0 ? lane : lane.slice(0, covered);
  const free = [...above]
    .reverse()
    .find((track) => !track.locked && !track.clips.some((clip) => intersects(clip, span)));
  if (free) return { edl, trackId: free.trackId };
  const added = addTrack(edl, 'video', { position: 'top' });
  const { trackId } = added.tracks[0];
  // A new track on top would cover titles and the logo too: it goes just above the picture.
  return { edl: covered > 0 ? moveTrack(added, trackId, covered) : added, trackId };
}

/**
 * Put a picture on the timeline with a slow move over it.
 * @param {Edl} edl
 * @param {{ filePath: string, type: string, filename?: string, source?: any }} media -
 *   A media item (the `media` of `POST /stock/fetch`, or one of the bin)
 * @param {{ time?: number, trackId?: string, duration?: number, move?: string,
 *   autoCrossfade?: boolean }} [opts] - `time`: where it starts (0);
 *   `trackId`: a video track a person dropped it on — unlocked, it goes
 *   there under the usual overlap rules; `move`: one of `MOVES`
 * @returns {{ edl: Edl, clipId: string, trackId: string, move: string, start: number,
 *   end: number }} `clipId` is '' — and the document unchanged — when it could not be placed
 */
export function placePicture(edl, media, opts = {}) {
  const nothing = { edl, clipId: '', trackId: '', move: '', start: 0, end: 0 };
  if (media?.type !== 'image' || !media.filePath) return nothing;
  const start = Math.max(0, snap(edl, Number.isFinite(opts.time) ? opts.time : 0));
  const length = opts.duration > 0 ? opts.duration : STILL_SECONDS;
  const span = { timelineStart: start, timelineEnd: snap(edl, start + length) };
  const asked = tracksOfType(edl, 'video').find(
    (track) => track.trackId === opts.trackId && !track.locked,
  );
  const target = asked ? { edl, trackId: asked.trackId } : trackAbovePicture(edl, span);
  const placed = insertMedia(target.edl, media, {
    ...{ time: start, trackId: target.trackId, duration: length },
    autoCrossfade: opts.autoCrossfade,
  });
  // Cutting into what was there makes new clips too: the picture is the one that starts here.
  const clipId = newClipIds(target.edl, placed).find((id) => {
    const { clip } = findClip(placed, id);
    return clip.sourceFile === media.filePath && Math.abs(clip.timelineStart - start) < 1e-6;
  });
  if (!clipId) return nothing;
  const move = MOVES.includes(opts.move) ? opts.move : nextMove(edl, start);
  const kenBurns = kenBurnsPreset(move, edl.resolution);
  // On the timeline the picture is called what it is called, not what its file is.
  const title = typeof media.source?.title === 'string' ? media.source.title.trim() : '';
  const named = title ? { label: title.slice(0, LABEL_CHARS) } : {};
  const moved = updateClip(placed, clipId, { ...named, transform: { kenBurns } });
  const { clip } = findClip(moved, clipId);
  return {
    ...{ edl: moved, clipId, trackId: target.trackId, move },
    ...{ start: clip.timelineStart, end: clip.timelineEnd },
  };
}
