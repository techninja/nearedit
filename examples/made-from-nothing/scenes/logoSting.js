/**
 * Scene 5 of "Made from nothing" — the visual and audio logo sting in
 * place of the plain-text end card. Builds the opening document from
 * `logo-sting/opening.js` and merges its tracks into the piece at `at`,
 * offsetting every clip's timeline position.
 * @module examples/made-from-nothing/scenes/logoSting
 */

import { OPENING_SECONDS, buildOpening } from '../../logo-sting/opening.js';

export { OPENING_SECONDS as STING_SECONDS };

/**
 * Offset every clip in a raw track by `delta` seconds.
 * @param {Record<string, any>} track
 * @param {number} delta
 * @returns {Record<string, any>}
 */
function offsetTrack(track, delta) {
  return {
    ...track,
    clips: track.clips.map((clip) => ({
      ...clip,
      timelineStart: Math.round((clip.timelineStart + delta) * 1e6) / 1e6,
      timelineEnd: Math.round((clip.timelineEnd + delta) * 1e6) / 1e6,
    })),
  };
}

/**
 * Merge the logo sting into the piece document at `at`. Called after all
 * other scenes are built — it appends new tracks rather than writing to
 * the piece's named tracks, so nothing collides.
 * @param {import('#utils/edl/types.js').Edl} doc
 * @param {number} at - Timeline position where the sting begins (seconds)
 * @param {{ width: number, height: number }} frame
 * @returns {import('#utils/edl/types.js').Edl}
 */
export function mergeLogoSting(doc, at, frame) {
  const sting = buildOpening(frame);
  const tracks = sting.tracks.map((track) => offsetTrack(track, at));
  return { ...doc, tracks: [...doc.tracks, ...tracks] };
}
