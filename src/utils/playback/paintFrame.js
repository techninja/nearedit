/**
 * Preview painter — the browser host of the shared frame compositor
 * (`#utils/compose`). It gives `drawFrame` what only a browser can provide:
 * scratch canvases, decoded stills, the current frame of each pooled
 * `<video>` element, fonts that are loaded the first time a title needs
 * them, and the transcripts captions are made from. What is not there yet
 * (a still, a font, a transcript) is left out of the frame and `onArrive`
 * asks for a repaint once it is.
 * Contract: docs/app-spec/COMPOSITOR.md § The host environment.
 * @module utils/playback/paintFrame
 */

import { drawFrame } from '#utils/compose/drawFrame.js';
import { createFontLoader } from '#utils/compose/fontLoader.js';
import { createFontRegistrar } from '#utils/compose/fontRegistrar.js';
import { frameInfo } from '#utils/compose/frame.js';
import { elementImages, requirements } from '#utils/compose/requirements.js';
import { beatSwapSlotAt } from '#utils/compositions/beatSwapSlot.js';
import { beatsOf } from '#utils/timeline/beats.js';
import { mediaFileUrl, pictureUrl } from '#utils/playback/mediaUrl.js';
import { hasFrame } from '#utils/playback/videoSlot.js';

/**
 * @typedef {Object} PainterSources
 * @property {ReturnType<typeof import('#utils/playback/videoPool.js').createVideoPool>} videos
 * @property {ReturnType<typeof import('#utils/playback/imageCache.js').createImageCache>} images
 * @property {ReturnType<typeof import('#utils/playback/captionWords.js').createWordSource>} words
 * @property {() => void} onArrive - A still or a font became available
 */

/**
 * Bind the compositor to a preview canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {PainterSources} sources
 * @returns {{ paint: (doc: any, time: number) => void }}
 */
export function createPainter(canvas, { videos, images, words, onArrive }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let fontReady = createFontLoader(document.fonts, onArrive);
  const ownFonts = createFontRegistrar(
    document.fonts,
    (family, source, descriptors) => new globalThis.FontFace(family, source, descriptors),
    mediaFileUrl,
    () => void (fontReady = createFontLoader(document.fonts, onArrive)),
  );
  /** @type {Map<string, any>} compositionId → edl or null while loading */
  const compEdls = new Map();
  /** @type {Map<string, any>} compositionId → project composition entry */
  const compEntries = new Map();

  /**
   * Fetch a composition's EDL, caching it. Calls `onArrive` when ready.
   * @param {string} projectId
   * @param {string} compositionId
   */
  function fetchEdl(projectId, compositionId) {
    if (compEdls.has(compositionId)) return;
    compEdls.set(compositionId, null);
    fetch(`/api/projects/${encodeURIComponent(projectId)}/compositions/${encodeURIComponent(compositionId)}/edl`)
      .then((r) => r.json())
      .then((edl) => { compEdls.set(compositionId, edl); onArrive(); })
      .catch(() => compEdls.set(compositionId, null));
  }

  /**
   * Fetch a project's composition list to get pool/kind metadata.
   * @param {string} projectId
   */
  function fetchEntries(projectId) {
    if (compEntries.has(projectId)) return;
    compEntries.set(projectId, null);
    fetch(`/api/projects/${encodeURIComponent(projectId)}/compositions`)
      .then((r) => r.json())
      .then((body) => {
        const list = Array.isArray(body) ? body : (body.data || []);
        const map = new Map(list.map((c) => [c.id, c]));
        compEntries.set(projectId, map);
        onArrive();
      })
      .catch(() => compEntries.set(projectId, null));
  }
  /** @type {import('#utils/compose/host.js').HostEnv} */
  const env = {
    createCanvas: (width, height) =>
      Object.assign(document.createElement('canvas'), { width, height }),
    image(path) {
      const still = images.get(pictureUrl(path));
      return still.ready ? still.image : null;
    },
    frameOf(clip) {
      const slot = videos.find(clip.clipId);
      return slot && hasFrame(slot) ? slot.el : null;
    },
    fontReady: (font, text) => fontReady(font, text),
    fonts: ownFonts,
    words: (clip) => words.get(clip),
    compositionEdl(clip, doc, time) {
      const { projectId, compositionId } = clip.composition || {};
      if (!compositionId) return null;

      // Ensure project composition entries are cached (for kind/params)
      fetchEntries(projectId);
      const projectEntries = compEntries.get(projectId);
      const compEntry = projectEntries?.get(compositionId);

      // For beat_swap: resolve the active pool slot and return its EDL
      if (compEntry?.kind === 'beat_swap') {
        const slotId = beatSwapSlotAt(clip, compEntry, doc, time, beatsOf);
        if (!slotId) return null;
        fetchEdl(projectId, slotId);
        const slotEdl = compEdls.get(slotId) || null;
        return slotEdl;
      }

      // Regular composition: fetch and return its EDL
      fetchEdl(projectId, compositionId);
      return compEdls.get(compositionId) || null;
    },
  };
  /** @type {any} The document whose fonts were last asked for */
  let warmed = null;

  return {
    /**
     * Draw the frame at `time` onto the canvas, at its current size.
     * @param {any} doc - The document
     * @param {number} time - Timeline seconds
     */
    paint(doc, time) {
      if (doc !== warmed) {
        warmed = doc;
        if (doc.fonts?.length) ownFonts(doc.fonts);
        for (const { font, text } of requirements(doc, env.words).fonts) fontReady(font, text);
        for (const path of elementImages(doc)) images.get(pictureUrl(path));
      }
      drawFrame(ctx, doc, time, env, frameInfo(doc, canvas.width, canvas.height));
    },

    /**
     * Video clips inside composition EDLs active at `time` (plus `lookahead` seconds).
     * The compositor uses this to acquire and preroll video slots for inner clips.
     * @param {any} doc
     * @param {number} time
     * @param {number} [lookahead]
     * @returns {{ clip: any, localTime: number, active: boolean }[]}
     */
    compositionClips(doc, time, lookahead = 0) {
      const result = [];
      for (const track of doc.tracks || []) {
        if (track.muted) continue;
        for (const clip of track.clips || []) {
          if (!clip.composition?.compositionId) continue;
          if (time >= clip.timelineEnd || time < clip.timelineStart - lookahead) continue;
          const active = time >= clip.timelineStart;
          const { projectId, compositionId } = clip.composition;
          const projectEntries = compEntries.get(projectId);
          const compEntry = projectEntries?.get(compositionId);
          if (!compEntry) continue;

          // For beat_swap, collect the current slot plus upcoming slots within lookahead
          const sampleTimes = [time];
          if (lookahead > 0 && compEntry.kind === 'beat_swap') {
            for (let t = time + 0.1; t < time + lookahead; t += 0.1) sampleTimes.push(t);
          }
          const seen = new Set();
          for (const sampleTime of sampleTimes) {
            const slotId = compEntry.kind === 'beat_swap'
              ? beatSwapSlotAt(clip, compEntry, doc, sampleTime, beatsOf)
              : compositionId;
            if (!slotId || seen.has(slotId)) continue;
            seen.add(slotId);
            fetchEdl(projectId, slotId);
            const slotEdl = compEdls.get(slotId);
            if (!slotEdl) continue;
            const localTime = (clip.sourceIn ?? 0) + (sampleTime - clip.timelineStart);
            for (const innerTrack of slotEdl.tracks || []) {
              if (innerTrack.type !== 'video' || innerTrack.muted) continue;
              for (const innerClip of innerTrack.clips || []) {
                if (localTime < innerClip.timelineStart || localTime >= innerClip.timelineEnd) continue;
                if (innerClip.sourceFile) result.push({ clip: innerClip, localTime, active: active && sampleTime === time });
              }
            }
          }
        }
      }
      return result;
    },
  };
}
