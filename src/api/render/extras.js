/**
 * The files a render saves beside its video when asked: the captions as a
 * subtitle file, and the credits the timeline owes as text.
 * Reference: docs/app-spec/CAPTIONS.md § Groups and timing, STOCK.md §
 * Where the credits go.
 * @module api/render/extras
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { creditsName, creditsText } from '#utils/stock/creditsText.js';
import { rendersDir, renderUrl } from './store.js';
import { subtitleCues, subtitleName, subtitleText } from './subtitles.js';

/**
 * Save a render's captions as a subtitle file beside it.
 * @param {import('./request.js').RenderRequest} request
 * @param {import('./words.js').WordTable} words
 * @param {string} file - The render's file name
 * @returns {{ subtitles: string, subtitlesUrl: string } | null} The file's
 *   name and where it is served; null when the timeline has no captions to write
 */
export function saveSubtitles(request, words, file) {
  const cues = subtitleCues(request.edl, words, { range: request.range });
  if (!cues.length) return null;
  const name = subtitleName(file, request.subtitles);
  writeFileSync(join(rendersDir(), name), subtitleText(cues, request.subtitles));
  return { subtitles: name, subtitlesUrl: renderUrl(name) };
}

/**
 * Save the credits a render owes beside it: `<name>.credits.txt`, ready
 * for a description box, or `.md` with links — of the whole timeline, or
 * of the part a range render shows.
 * @param {import('./request.js').RenderRequest} request
 * @param {string} file - The render's file name
 * @returns {{ credits: string, creditsUrl: string } | null} The file's name
 *   and where it is served; null when no clip that shows carries a credit
 */
export function saveCredits(request, file) {
  const text = creditsText(request.edl, { format: request.credits, range: request.range });
  if (!text) return null;
  const name = creditsName(file, request.credits);
  writeFileSync(join(rendersDir(), name), text);
  return { credits: name, creditsUrl: renderUrl(name) };
}
