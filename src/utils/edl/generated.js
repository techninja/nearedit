/**
 * Generated clips as edits — clips that are described instead of filmed
 * (docs/app-spec/GENERATE.md). A generated clip carries `generate: { kind,
 * prompt, negative, preset, settings, seed, start, key, takes, take }`: the
 * description is the source of truth for what should be made, the takes
 * are what was made, and the clip plays one of them like any media. Here:
 * putting one on the timeline and changing its description. Takes are
 * `generatedTakes.js`. Isomorphic and pure.
 * @module utils/edl/generated
 */

import { describe, isGeneratedClip } from '#utils/generate/block.js';
import { KINDS, newSeed } from '#utils/generate/kinds.js';
import { takeIsFor } from '#utils/generate/state.js';
import { cleanSettings, fieldTakes } from '#utils/generate/values.js';
import { createClip, newId } from './factory.js';
import { playGenerated } from './generatedClip.js';
import { attachTake, chooseTake } from './generatedTakes.js';
import { changeClip, tracksOfType } from './immutable.js';
import { isPlainObject } from './jsonBag.js';
import { addClips, pickTrack } from './placement.js';
import { timelineDuration } from './query.js';
import { rippleInsert } from './ripple.js';
import { finite, fpsOf, frameDuration, snap } from './time.js';

/** @typedef {import('./types.js').Edl} Edl */

/** How far a generated still is pushed in over its length: a gentle move. */
export const STILL_MOVE = Object.freeze({ enabled: true, startScale: 1, endScale: 1.08 });
const LABEL = 40;

/**
 * @param {Record<string, any>} description
 * @returns {string} What a clip is called by default: the start of its words
 */
export function generatedLabel(description) {
  const words = String(description[KINDS[description.kind].words] || '');
  return words.split('\n')[0].slice(0, LABEL).trim();
}

/**
 * @typedef {Object} InsertGeneratedOptions
 * @property {number} [time] - Where the clip starts. Default: the end of its track
 * @property {number} [duration=5] - Its length — for a video also the wish
 *   a generation is asked for
 * @property {string} [trackId] - A video track (an audio track for speech).
 *   Default: the track next to the divider; a locked target is skipped
 * @property {any} [take] - A result to attach at once: the stand-in card
 *   `POST /generate/standin` made for the description
 * @property {boolean} [ripple=false] - Open a gap instead of overlapping
 * @property {boolean} [autoCrossfade=true] - See crossfade.js
 */

/**
 * Put a generated clip on the timeline. Without a take it is a placeholder
 * until one is attached (`attachTake`); with the stand-in card of its
 * description it is ordinary media from the first moment. A still gets a
 * gentle move over its length. Find it with `newClipIds(before, after)`.
 * @param {Edl} edl
 * @param {any} spec - The description: `{ kind, prompt, negative, preset,
 *   settings, seed, start }` (speech: `{ kind, text, voice, speed, engine }`),
 *   read as `describe` reads it. Without a seed a new one is drawn
 * @param {InsertGeneratedOptions} [opts]
 * @returns {Edl}
 */
export function insertGenerated(edl, spec, opts = {}) {
  const given = isPlainObject(spec) ? spec : {};
  const description = describe(given);
  const kind = KINDS[description.kind];
  if (Object.hasOwn(description, 'seed') && !Number.isFinite(Number(given.seed)))
    description.seed = newSeed();
  const lane = tracksOfType(edl, kind.track);
  const order = kind.track === 'video' ? [...lane].reverse() : lane;
  const picked = pickTrack(edl, kind.track, opts.trackId, order);
  let doc = picked.edl;
  const wanted = finite(opts.duration, 0) > 0 ? opts.duration : 5;
  const length = Math.max(frameDuration(doc), snap(doc, wanted));
  const start = Number.isFinite(opts.time)
    ? Math.max(0, snap(doc, opts.time))
    : snap(doc, timelineDuration([picked.track]));
  if (opts.ripple) doc = rippleInsert(doc, start, length);
  const clipId = newId('clip');
  const clip = createClip({
    ...{ clipId, timelineStart: start, timelineEnd: snap(doc, start + length), sourceIn: 0 },
    ...{ label: generatedLabel(description), placeholder: true },
    ...(description.kind === 'image' && { transform: { kenBurns: { ...STILL_MOVE } } }),
    generate: { ...description, key: '', takes: [], take: 0 },
  });
  doc = addClips(doc, [{ trackId: picked.track.trackId, clip }], {
    autoCrossfade: opts.autoCrossfade,
  });
  return opts.take ? attachTake(doc, { ...opts.take, clipId }) : doc;
}

/**
 * Change the description of a generated clip: any of its fields. The takes
 * stay, and the one that plays keeps playing — the clip is then out of
 * date (`generateState`) until a take of the new description is attached,
 * or, when one of its takes was made from exactly this description, that
 * take plays again: the same description never runs twice.
 * @param {Edl} edl
 * @param {string} clipId - A clip on a locked track is left alone
 * @param {Record<string, any>} patch - Fields of the description; `settings`
 *   is merged name by name (`null` removes one); `kind` may change between
 *   `image` and `video`. A value that cannot be used leaves its field alone
 * @param {import('./generatedTakes.js').TakeOptions} [opts] - For a take
 *   that plays again with another length: as `chooseTake` takes them
 * @returns {Edl} The same document when nothing changed
 */
export function updateGenerate(edl, clipId, patch, opts = {}) {
  if (!isPlainObject(patch)) return edl;
  let again = -1;
  const described = changeClip(edl, clipId, (clip) => {
    if (!isGeneratedClip(clip)) return clip;
    const block = /** @type {any} */ (clip.generate);
    /** @type {Record<string, any>} */
    const next = { ...block };
    for (const field of KINDS[block.kind].fields) {
      const { name } = field;
      if (!Object.hasOwn(patch, name) || !fieldTakes(field, patch[name])) continue;
      if (name !== 'settings') next[name] = patch[name];
      else {
        const merged = { ...block.settings, ...patch.settings };
        for (const key of Object.keys(merged)) if (merged[key] === null) delete merged[key];
        next.settings = cleanSettings(merged);
      }
    }
    const swap =
      Object.hasOwn(KINDS, patch.kind) && KINDS[patch.kind].fields === KINDS[block.kind].fields;
    if (swap) next.kind = patch.kind;
    const wanted = describe(next);
    again = block.takes.findIndex(
      (/** @type {any} */ take) => !take.standIn && takeIsFor(wanted, take),
    );
    const changed = playGenerated(clip, next, fpsOf(edl));
    const auto = clip.label === generatedLabel(describe(block));
    return changed !== clip && auto ? { ...changed, label: generatedLabel(wanted) } : changed;
  });
  // A take that was made from exactly this plays again — chosen like any take, so that a
  // clip whose length follows it is settled among its neighbours.
  return again >= 0 ? chooseTake(described, clipId, again, opts) : described;
}
