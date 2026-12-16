/**
 * The takes of a generated clip as the strip shows them: for each one what
 * to show of it — a picture, a frame of a video, the waveform of narration
 * — whether it plays, and what is known about it. Pure and isomorphic.
 * @module utils/generateUi/takesView
 */

import { query } from '#utils/api/http.js';
import { fileExtension, mediaFileUrl } from '#utils/playback/mediaUrl.js';

const PICTURES = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
const SOUNDS = ['wav', 'mp3', 'flac', 'ogg', 'm4a', 'aac'];
/** Height of the frame of a video take, pixels. */
const FRAME_HEIGHT = 120;

/**
 * @typedef {Object} TakeView
 * @property {number} index - Into `generate.takes`
 * @property {string} key
 * @property {string} file
 * @property {boolean} playing - It is the take the clip plays
 * @property {boolean} standIn
 * @property {'image'|'video'|'audio'} media - What its file holds
 * @property {string} picture - Where its picture is read from; '' for sound
 * @property {number} duration - Seconds; 0 for a still
 * @property {string} label - "Take 2", "Stand-in"
 * @property {string} title - What is known about it, in a line
 */

/**
 * @param {string} file
 * @returns {'image'|'video'|'audio'}
 */
export function mediaOf(file) {
  const ext = fileExtension(file);
  return PICTURES.includes(ext) ? 'image' : SOUNDS.includes(ext) ? 'audio' : 'video';
}

/**
 * @param {import('#utils/generate/index.js').Take} take
 * @returns {string} "Seed 7 · Stable Diffusion XL 1.0 · 1344 × 768", "Kokoro · 6.4 s"
 */
export function takeFacts(take) {
  if (take.standIn) return 'A stand-in: nothing was generated';
  return [
    take.seed ? `Seed ${take.seed}` : '',
    take.model || '',
    take.width && take.height ? `${take.width} × ${take.height}` : '',
    take.duration ? `${take.duration.toFixed(1)} s` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * @param {any} clip - A generated clip
 * @returns {TakeView[]} In the order they were made
 */
export function takeViews(clip) {
  const { takes = [], take: chosen = 0 } = clip?.generate || {};
  let made = 0;
  return takes.map((/** @type {any} */ take, /** @type {number} */ index) => {
    const media = mediaOf(take.file);
    if (!take.standIn) made += 1;
    const frame = `/api/previews/frame${query({ path: take.file, time: 0, height: FRAME_HEIGHT })}`;
    return {
      ...{ index, key: take.key, file: take.file, playing: index === chosen },
      ...{ standIn: take.standIn, media, duration: take.duration || 0 },
      picture: media === 'image' ? mediaFileUrl(take.file) : media === 'video' ? frame : '',
      label: take.standIn ? 'Stand-in' : `Take ${made}`,
      title: takeFacts(take),
    };
  });
}
