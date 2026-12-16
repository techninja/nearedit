/**
 * The takes of generated clips as edits: attaching the result of a finished
 * job to the clips it is for, choosing which take plays, and removing one.
 * Generation is not reproducible: every result is kept until removed. Pure.
 * Contract: docs/app-spec/GENERATE.md § In the document, "Takes".
 * @module utils/edl/generatedTakes
 */

import { isGeneratedClip } from '#utils/generate/block.js';
import { takeIsFor } from '#utils/generate/state.js';
import { addTake, cleanTake } from '#utils/generate/takes.js';
import { settle } from './crossfade.js';
import { playGenerated } from './generatedClip.js';
import { indexClips, mapClips } from './immutable.js';
import { retimeMarkers } from './markers.js';
import { allClips } from './query.js';
import { retimeRegions } from './regions.js';
import { shiftClips } from './shift.js';
import { speechRun } from './speech.js';
import { EPS, fpsOf } from './time.js';

/** @typedef {import('./types.js').Edl} Edl */
/** @typedef {import('./types.js').Clip} Clip */
/** @typedef {{ ripple?: boolean, run?: boolean, autoCrossfade?: boolean }} TakeOptions - `ripple`:
 *   when a clip's length follows its take, what comes after it moves with it, on every
 *   track; `run: false`: not even the narration that follows it closely (`speechRun`) */

/**
 * Replace one clip by what it becomes with a new block, and settle its
 * track: a clip that grew over its neighbour cross-fades with it or
 * overwrites it, as a trimmed one would. With `ripple`, everything that
 * began at or after the clip's old end moves by as much as the end did;
 * without, only the narration that follows a speech clip closely does.
 * @param {Edl} edl
 * @param {string} clipId
 * @param {(block: any) => any} change - The new block; the block itself to change nothing
 * @param {TakeOptions & { locked?: boolean }} opts - `locked`: also on a locked track
 * @returns {Edl}
 */
function changeBlock(edl, clipId, change, opts) {
  const ref = indexClips(edl).get(clipId);
  if (!ref || !isGeneratedClip(ref.clip) || (ref.track.locked && !opts.locked)) return edl;
  const block = change(ref.clip.generate);
  const next = block === ref.clip.generate ? ref.clip : playGenerated(ref.clip, block, fpsOf(edl));
  if (next === ref.clip) return edl;
  let raw = mapClips(edl, (clip) => (clip === ref.clip ? next : clip), true);
  const moved = next.timelineEnd - ref.clip.timelineEnd;
  if (!moved) return raw;
  let incoming = [clipId];
  if (opts.ripple) {
    const from = ref.clip.timelineEnd - EPS;
    const shifted = shiftClips(raw, (clip) =>
      clip.clipId !== clipId && clip.timelineStart >= from ? moved : 0,
    );
    const retime = (/** @type {number} */ time) => (time >= from ? time + moved : time);
    raw = retimeRegions(retimeMarkers(shifted.edl, retime), retime);
    incoming = [clipId, ...shifted.moved];
  } else if (opts.run !== false) {
    // Narration laid end to end stays end to end, whatever the other tracks do.
    const run = new Set(speechRun(ref.track, ref.clip));
    const shifted = shiftClips(raw, (clip) => (run.has(clip.clipId) ? moved : 0));
    [raw, incoming] = [shifted.edl, [clipId, ...shifted.moved]];
  }
  return settle(edl, raw, { incoming, autoCrossfade: opts.autoCrossfade });
}

/**
 * Attach a finished take to the clips it is for: every generated clip
 * whose description, on the basis the take was made on, gives the take's
 * key — clips with the same description share a take, and the same
 * description never runs twice — and the clip the job was asked for
 * (`made.clipId`), also when its description has changed meanwhile: the
 * work is kept, and the clip says it is out of date. The take plays at
 * once. A stand-in card is taken only by a clip nothing was generated for
 * yet. Clips on locked tracks get it too. Not an undo step of its own:
 * commit it with `{ record: false }`.
 * @param {Edl} edl
 * @param {any} made - The result of a `generate` job or of `POST
 *   /generate/standin`: `{ file, key, kind, width, height, duration, seed,
 *   backend, standIn, basis, model, license, clipId }` (`cleanTake`)
 * @param {TakeOptions} [opts]
 * @returns {Edl} The same document when the result is not usable or no
 *   clip takes it
 */
export function attachTake(edl, made, opts = {}) {
  const take = cleanTake(made);
  if (!take) return edl;
  const asked = typeof made.clipId === 'string' ? made.clipId : '';
  const wanted = (/** @type {Clip} */ clip) =>
    isGeneratedClip(clip) &&
    (made.kind === undefined || made.kind === clip.generate.kind) &&
    (clip.clipId === asked || takeIsFor(clip.generate, take));
  const ids = allClips(edl)
    .filter(({ clip }) => wanted(clip))
    .map(({ clip }) => clip.clipId);
  return ids.reduce(
    (doc, id) => changeBlock(doc, id, (block) => addTake(block, take), { ...opts, locked: true }),
    edl,
  );
}

/**
 * Choose which take of a clip plays. The description's seed follows the
 * take's, so that going back to an earlier seed is not "out of date".
 * @param {Edl} edl
 * @param {string} clipId - A clip on a locked track is left alone
 * @param {number} index - Into `generate.takes`
 * @param {TakeOptions} [opts]
 * @returns {Edl} The same document for an index that is not a take, or the one playing
 */
export function chooseTake(edl, clipId, index, opts = {}) {
  return changeBlock(
    edl,
    clipId,
    (block) => {
      const take = Number.isInteger(index) ? block.takes[index] : undefined;
      if (!take || index === block.take) return block;
      const seeded = Object.hasOwn(block, 'seed') && !take.standIn;
      return { ...block, take: index, ...(seeded && { seed: take.seed }) };
    },
    opts,
  );
}

/**
 * Remove a take from a clip. The file stays on disk — other clips, and
 * undo, may still play it. When the playing take goes, the one after it
 * plays (the one before, when it was the last); when none is left the clip
 * is a placeholder until a stand-in is attached again.
 * @param {Edl} edl
 * @param {string} clipId - A clip on a locked track is left alone
 * @param {number} index - Into `generate.takes`
 * @param {TakeOptions} [opts]
 * @returns {Edl} The same document for an index that is not a take
 */
export function removeTake(edl, clipId, index, opts = {}) {
  return changeBlock(
    edl,
    clipId,
    (block) => {
      if (!Number.isInteger(index) || !block.takes[index]) return block;
      const takes = block.takes.filter(
        (/** @type {any} */ _one, /** @type {number} */ i) => i !== index,
      );
      const playing = index < block.take ? block.take - 1 : block.take;
      return { ...block, takes, take: Math.max(0, Math.min(playing, takes.length - 1)) };
    },
    opts,
  );
}
