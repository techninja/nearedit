/**
 * The files a render may save beside its video — subtitles, credits — as
 * the store knows them: what their names end in, where they are for a
 * video, and that one deleted on its own is no longer part of the render.
 * @module api/render/beside
 */

import { CREDIT_FORMATS } from '#utils/stock/creditsText.js';
import { SUBTITLE_FORMATS } from './subtitles.js';

/** What the files beside a video end in, by the key a render's record names them under. */
const BESIDE = {
  subtitles: SUBTITLE_FORMATS.map((format) => `.${format}`),
  credits: CREDIT_FORMATS.map((format) => `.credits.${format}`),
};

/** Every ending of a file beside a video: `.srt`, `.vtt`, `.credits.txt`, `.credits.md`. */
export const BESIDE_ENDINGS = Object.freeze(Object.values(BESIDE).flat());

/**
 * @param {string} video - Path of a render, ending in its extension
 * @returns {string[]} The paths its subtitle and credits files would have
 */
export function besidePaths(video) {
  const stem = video.replace(/\.[^./\\]+$/, '');
  return BESIDE_ENDINGS.map((ending) => `${stem}${ending}`);
}

/**
 * Take out of a render's record the files beside it that are gone.
 * @param {Record<string, any>} record - Changed in place
 * @param {(name: string) => boolean} exists - Whether a file of that name is still served
 */
export function dropMissing(record, exists) {
  for (const kind of Object.keys(BESIDE)) {
    if (!record[kind] || exists(record[kind])) continue;
    delete record[kind];
    delete record[`${kind}Url`];
  }
}
