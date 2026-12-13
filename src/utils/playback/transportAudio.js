/**
 * Audio readiness helper for the transport engine.
 * Extracted from transportEngine.js.
 * @module utils/playback/transportAudio
 */

import { peekAudioGraph } from '#utils/playback/audioGraph.js';

/**
 * Wait until all currently parked audio voices have enough data to start
 * playing without stalling. Resolves immediately if there are no voices,
 * the audio context is not running, or voices are still loading their src.
 * Times out after `maxMs` to never block playback indefinitely.
 * @param {import('#utils/playback/audioMixer.js').Mixer} mixer
 * @param {number} [maxMs]
 * @returns {Promise<void>}
 */
export function waitForAudio(mixer, maxMs = 400) {
  const graph = peekAudioGraph?.();
  if (!graph || graph.ctx.state !== 'running') return Promise.resolve();
  const voices = mixer.voices().filter((v) => v.clipId && v.el.src);
  if (voices.length === 0) return Promise.resolve();
  // Only wait on voices that have already started loading (networkState LOADING or LOADED).
  const loading = voices.filter(
    (v) => v.el.networkState === 2 /* NETWORK_LOADING */ && v.el.readyState < 3,
  );
  if (loading.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const deadline = setTimeout(resolve, maxMs);
    let remaining = loading.length;
    for (const voice of loading) {
      voice.el.addEventListener(
        'canplay',
        () => {
          if (--remaining <= 0) {
            clearTimeout(deadline);
            resolve();
          }
        },
        { once: true },
      );
    }
  });
}
