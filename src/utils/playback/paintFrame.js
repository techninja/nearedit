/**
 * Preview painter — the browser host of the shared frame compositor.
 * Contract: docs/app-spec/COMPOSITOR.md § The host environment.
 * @module utils/playback/paintFrame
 */

import { drawFrame } from '#utils/compose/drawFrame.js';
import { createFontLoader } from '#utils/compose/fontLoader.js';
import { createFontRegistrar } from '#utils/compose/fontRegistrar.js';
import { frameInfo } from '#utils/compose/frame.js';
import { elementImages, requirements } from '#utils/compose/requirements.js';
import { beatSwapSlotAt } from '#utils/compositions/beatSwapSlot.js';
import { resolveBeatSwapParams } from '#utils/compositions/beatSwap.js';
import { flashOverlayEdl, dissolveTransition } from '#utils/compositions/beatSwapFlash.js';
import { beatsOf } from '#utils/timeline/beats.js';
import { mediaFileUrl, pictureUrl } from '#utils/playback/mediaUrl.js';
import { hasFrame } from '#utils/playback/videoSlot.js';
import { createEdlCache, paintBeatSwapDebug } from './paintFrameEdls.js';
import { compositionClips } from './paintFrameClips.js';

/**
 * @typedef {Object} PainterSources
 * @property {ReturnType<typeof import('#utils/playback/videoPool.js').createVideoPool>} videos
 * @property {ReturnType<typeof import('#utils/playback/imageCache.js').createImageCache>} images
 * @property {ReturnType<typeof import('#utils/playback/captionWords.js').createWordSource>} words
 * @property {() => void} onArrive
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
  const { compEdls, compEntries, fetchEdl, fetchEntries } = createEdlCache(onArrive);

  /** @type {import('#utils/compose/host.js').HostEnv} */
  const env = {
    createCanvas: (w, h) =>
      Object.assign(document.createElement('canvas'), { width: w, height: h }),
    image(path) {
      const s = images.get(pictureUrl(path));
      return s.ready ? s.image : null;
    },
    frameOf(clip) {
      const s = videos.find(clip.clipId);
      return s && hasFrame(s) ? s.el : null;
    },
    fontReady: (font, text) => fontReady(font, text),
    fonts: ownFonts,
    words: (clip) => words.get(clip),
    compositionEdl(clip, doc, time) {
      const { projectId, compositionId } = clip.composition || {};
      if (!compositionId) return null;
      fetchEntries(projectId);
      const compEntry = compEntries.get(projectId)?.get(compositionId);
      if (compEntry?.kind === 'beat_swap') {
        const slot = beatSwapSlotAt(clip, compEntry, doc, time, beatsOf);
        if (!slot) return null;
        fetchEdl(projectId, slot.compositionId);
        const slotEdl = compEdls.get(slot.compositionId);
        if (slotEdl) slotEdl._localTime = slot.localTime;
        return slotEdl || null;
      }
      fetchEdl(projectId, compositionId);
      return compEdls.get(compositionId) || null;
    },
    compositionOverlayEdl(clip, doc, time) {
      const { projectId, compositionId } = clip.composition || {};
      if (!compositionId) return null;
      const compEntry = compEntries.get(projectId)?.get(compositionId);
      if (compEntry?.kind !== 'beat_swap') return null;
      if (resolveBeatSwapParams(compEntry.params).transition === 'cut') return null;
      return flashOverlayEdl(clip, compEntry, doc, time, beatsOf);
    },
    compositionDissolve(clip, doc, time) {
      const { projectId, compositionId } = clip.composition || {};
      if (!compositionId) return null;
      const compEntry = compEntries.get(projectId)?.get(compositionId);
      if (compEntry?.kind !== 'beat_swap') return null;
      return dissolveTransition(clip, compEntry, doc, time, beatsOf, (cid) => {
        fetchEdl(projectId, cid);
        return compEdls.get(cid) || null;
      });
    },
  };

  let warmed = null;
  let debugBeatSwap = false;

  return {
    paint(doc, time) {
      if (doc !== warmed) {
        warmed = doc;
        if (doc.fonts?.length) ownFonts(doc.fonts);
        for (const { font, text } of requirements(doc, env.words).fonts) fontReady(font, text);
        for (const path of elementImages(doc)) images.get(pictureUrl(path));
      }
      drawFrame(ctx, doc, time, env, frameInfo(doc, canvas.width, canvas.height));
      if (debugBeatSwap)
        paintBeatSwapDebug(ctx, doc, time, compEntries, compEdls, env.compositionOverlayEdl);
    },
    set debugBeatSwap(v) {
      debugBeatSwap = v;
    },
    get debugBeatSwap() {
      return debugBeatSwap;
    },
    compositionClips: (doc, time, lookahead = 0) =>
      compositionClips(doc, time, lookahead, compEntries, compEdls, fetchEdl),
  };
}
