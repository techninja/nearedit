/**
 * A small authoring kit over the document operations: add a generator, a
 * title or a music clip, give it effects and keyframes, and get its id back
 * to refer to. Everything goes through the same operations the editor uses.
 */

import {
  addEffect,
  addMarker,
  insertGenerator,
  insertMusicClip,
  insertTitle,
  setClipFades,
  setKeyframe,
  trimClipEnd,
  updateClip,
} from '#utils/edl/index.js';
import { GENERATORS } from '#utils/compose/index.js';

/** @param {string} id - A particle preset id */
export function particlePreset(id) {
  const presets = GENERATORS.find((g) => g.type === 'particles')?.presets || [];
  const preset = presets.find((p) => p.id === id);
  if (!preset) throw new Error(`No particle preset "${id}"`);
  return preset;
}

/**
 * @param {import('#utils/edl/types.js').Edl} start
 */
export function stage(start) {
  let doc = start;
  const ids = () => new Set(doc.tracks.flatMap((t) => t.clips.map((c) => c.clipId)));
  const added = (/** @type {Set<string>} */ before) => {
    const id = [...ids()].find((each) => !before.has(each));
    if (!id) throw new Error('The clip was not added (does it overlap one on its track?)');
    return id;
  };
  let seed = 100;
  return {
    doc: () => doc,
    /** A generator clip on a track over [from, to]. */
    generator(trackId, [from, to], type, params = {}, clip = {}) {
      const before = ids();
      const opts = {
        time: from,
        duration: to - from,
        trackId,
        clip,
        autoCrossfade: false,
      };
      doc = insertGenerator(doc, { type, params, seed: (seed += 7) }, opts);
      return added(before);
    },
    /** A particle preset on a track, with its blend mode. */
    particles(trackId, span, presetId, params = {}, clip = {}) {
      const preset = particlePreset(presetId);
      const merged = { ...preset.params, ...params };
      const look = {
        ...(preset.blendMode ? { blendMode: preset.blendMode } : {}),
        ...clip,
      };
      return this.generator(trackId, span, 'particles', merged, look);
    },
    /** A title on a track over [from, to]; `text` is a text block. */
    title(trackId, [from, to], text) {
      const before = ids();
      doc = insertTitle(doc, {
        text,
        time: from,
        duration: to - from,
        trackId,
      });
      return added(before);
    },
    /**
     * A music clip — a song for NearEdit's own synth — on an audio track from
     * `from`: the whole song, or as much of it as fits before `until`.
     * @param {string} trackId
     * @param {number} from
     * @param {any} song
     * @param {{ label?: string, until?: number, volume?: number, intent?: string,
     *   fadeIn?: number, fadeOut?: number }} [mix]
     * @returns {string} The clip's id
     */
    music(trackId, from, song, mix = {}) {
      const { label, until, volume = 1, intent, fadeIn = 0, fadeOut } = mix;
      const before = ids();
      doc = insertMusicClip(doc, song, { time: from, trackId, label, autoCrossfade: false });
      const id = added(before);
      doc = updateClip(doc, id, { volume, ...(intent && { intent }) });
      const clip = doc.tracks.flatMap((t) => t.clips).find((each) => each.clipId === id);
      const cut = until !== undefined && until < clip.timelineEnd - 1e-6;
      if (cut) doc = trimClipEnd(doc, id, until);
      // A song that is cut short is let go, not chopped.
      const out = fadeOut ?? (cut ? Math.min(0.25, (until - clip.timelineStart) / 3) : 0);
      if (fadeIn || out) doc = setClipFades(doc, id, { fadeIn, fadeOut: out });
      return id;
    },
    /** A marker: a name for a moment of the timeline. */
    marker(time, label) {
      doc = addMarker(doc, time, { label, markerId: `m${Math.round(time * 100)}` });
    },
    /** Change a clip: transform, fades, blend mode… */
    patch(clipId, patch) {
      doc = updateClip(doc, clipId, patch);
    },
    /** Add an effect to a clip; returns the path prefix its keyframes use. */
    effect(clipId, type, params = {}) {
      const effectId = `${type}_${(seed += 1)}`;
      doc = addEffect(doc, { clipId }, type, { params, effectId });
      return `effects.${effectId}`;
    },
    /** Keyframes on one property: [[time, value, ease?], …] in timeline seconds. */
    keys(clipId, path, keys) {
      for (const [time, value, ease = 'linear'] of keys) {
        const next = setKeyframe(doc, clipId, path, time, value, { ease });
        if (next === doc) throw new Error(`Cannot key ${path} at ${time}`);
        doc = next;
      }
    },
  };
}
