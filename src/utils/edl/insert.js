/**
 * Inserting media from the bin and title clips. Isomorphic and pure.
 * @module utils/edl/insert
 */

import { creditFromSource } from '#utils/stock/credit.js';
import { createClip, defaultText, newId } from './factory.js';
import { timelineDuration } from './query.js';
import { tracksOfType } from './immutable.js';
import { addOverlay, overlaySpan } from './overlayClip.js';
import { addClips, pairedAudioTracks, pickTrack } from './placement.js';
import { rippleInsert } from './ripple.js';
import { mergeShape } from './sanitize.js';
import { EPS, clamp, finite, floorToFrame, frameDuration, snap } from './time.js';
import { fontEnums } from './fontEnums.js';

/** @typedef {import('./types.js').Edl} Edl */

/**
 * @typedef {Object} InsertMediaOptions
 * @property {number} [time] @property {string} [trackId] @property {string} [audioTrackId]
 * @property {boolean} [withAudio=true] @property {number} [sourceIn=0]
 * @property {number} [sourceOut] @property {number} [duration=5]
 * @property {boolean} [ripple=false] @property {boolean} [autoCrossfade=true]
 */

/**
 * Put a media item on the timeline. A video with sound becomes a video clip
 * plus a linked audio clip; an audio file goes to an audio track; an image
 * gets a duration of its own (5 s by default) and a source window that
 * starts at 0. An item that says where it came from (`source` — a found
 * picture, STOCK.md) gives its clips their credit.
 * @param {Edl} edl
 * @param {{ filePath: string, type: string, duration?: number, hasAudio?: boolean,
 *   filename?: string, source?: object|null }} item - A MediaItem (API.md)
 * @param {InsertMediaOptions} [opts]
 * @returns {Edl} Unchanged for items that cannot be placed (e.g. text files)
 */
export function insertMedia(edl, item, opts = {}) {
  if (!item?.filePath || !['video', 'audio', 'image'].includes(item.type)) return edl;
  const isAudio = item.type === 'audio';
  const lane = tracksOfType(edl, isAudio ? 'audio' : 'video');
  const main = pickTrack(
    edl,
    isAudio ? 'audio' : 'video',
    opts.trackId,
    isAudio ? lane : [...lane].reverse(),
  );
  let doc = main.edl;
  const targets = [main.track];
  if (item.type === 'video' && item.hasAudio && opts.withAudio !== false) {
    const sound = pickTrack(doc, 'audio', opts.audioTrackId, pairedAudioTracks(doc, main.track));
    doc = sound.edl;
    targets.push(sound.track);
  }

  const known = item.duration > 0 ? item.duration : Infinity;
  const fallback = finite(opts.duration, 0) > 0 ? opts.duration : 5;
  let sourceIn = 0;
  let length = snap(doc, fallback);
  if (item.type !== 'image') {
    sourceIn = clamp(finite(opts.sourceIn, 0), 0, known);
    const sourceOut = Math.min(finite(opts.sourceOut, known), known);
    length = floorToFrame(doc, Number.isFinite(sourceOut) ? sourceOut - sourceIn : fallback);
  }
  if (length < frameDuration(doc) - EPS) return edl;

  const start = Number.isFinite(opts.time)
    ? Math.max(0, snap(doc, opts.time))
    : snap(doc, timelineDuration(targets));
  if (opts.ripple) doc = rippleInsert(doc, start, length);
  const ids = targets.map(() => newId('clip'));
  const credit = creditFromSource(item.source);
  const items = targets.map((track, i) => ({
    trackId: track.trackId,
    clip: createClip({
      ...(credit && { credit }),
      clipId: ids[i],
      linkedClipId: targets.length > 1 ? ids[1 - i] : '',
      sourceFile: item.filePath,
      sourceIn,
      sourceOut: sourceIn + length,
      timelineStart: start,
      timelineEnd: snap(doc, start + length),
      label: item.filename || '',
    }),
  }));
  return addClips(doc, items, { autoCrossfade: opts.autoCrossfade });
}

/**
 * Add a title clip to the front-most video track (or a new one on top).
 * @param {Edl} edl
 * @param {{ text: string | Record<string, any>, time?: number, duration?: number,
 *   trackId?: string, autoCrossfade?: boolean }} title
 * @returns {Edl}
 */
export function insertTitle(edl, title) {
  const patch = typeof title?.text === 'string' ? { content: title.text } : title?.text;
  const text = mergeShape(defaultText(), patch, fontEnums(edl.fonts));
  if (!text.content) return edl;
  const clip = createClip({
    ...overlaySpan(edl, title.time, title.duration),
    text,
    intent: 'title',
    label: text.content.split('\n')[0].slice(0, 40),
  });
  return addOverlay(edl, clip, title);
}

/** Default duration for a composition clip when none is known, seconds. */
const COMPOSITION_SECONDS = 5;

/**
 * Put a composition clip on the timeline.
 * @param {Edl} edl
 * @param {{ id: string, name: string, projectId: string, duration?: number }} composition
 * @param {{ time?: number, trackId?: string, autoCrossfade?: boolean }} [opts]
 * @returns {Edl}
 */
export function insertComposition(edl, composition, opts = {}) {
  if (!composition?.id || !composition?.projectId) return edl;
  const main = pickTrack(edl, 'video', opts.trackId, [...tracksOfType(edl, 'video')].reverse());
  const dur = composition.duration > 0 ? composition.duration : COMPOSITION_SECONDS;
  const length = snap(main.edl, dur);
  if (length < frameDuration(main.edl) - EPS) return edl;
  const t = Number.isFinite(opts.time)
    ? Math.max(0, snap(main.edl, opts.time))
    : snap(main.edl, timelineDuration([main.track]));
  const clip = createClip({
    composition: { projectId: composition.projectId, compositionId: composition.id },
    sourceIn: 0,
    sourceOut: length,
    timelineStart: t,
    timelineEnd: snap(main.edl, t + length),
    label: composition.name || '',
  });
  return addClips(main.edl, [{ trackId: main.track.trackId, clip }], {
    autoCrossfade: opts.autoCrossfade,
  });
}
