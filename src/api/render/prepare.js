/**
 * Everything a render plan needs that takes I/O: rendering the music the
 * timeline plays and does not have yet, probing the sources and the cutout
 * files, reading the transcripts its captions are made from and detecting
 * what FFmpeg can do.
 * @module api/render/prepare
 */

import { HttpError } from '../lib/httpErrors.js';
import { renderMusicOf } from '../music/timeline.js';
import { getCapabilities } from './capabilities.js';
import { cutoutFiles, cutoutWarnings } from './cutouts.js';
import { RenderError } from './errors.js';
import { generatedWarnings } from './generated.js';
import { probeSources } from './probe.js';
import { renderableClips, renderSources } from './scope.js';
import { loadWords } from './words.js';
import { createEnv } from '../compose/index.js';

/**
 * @param {{ tracks?: any[] }} edl - A checked EDL
 * @param {{ signal?: AbortSignal, log?: (message: string) => void }} [opts]
 * @returns {Promise<{ probes: Record<string, any>,
 *   capabilities: import('./capabilities.js').Capabilities,
 *   words: import('./words.js').WordTable, warnings: string[] }>} `words`:
 *   the transcripts of the captioned clips' files; `warnings`: what the
 *   render cannot honour — a captioned file without a transcript, a clip
 *   whose person cutout is not made, a generated clip that is still a
 *   stand-in or out of date
 * @throws {RenderError} 422 for an unreadable source or a song too heavy to
 *   render, 503 when FFmpeg is missing or cannot encode H.264
 */
export async function prepareRender(edl, opts = {}) {
  // Music is made, not asked for: a missing rendering exists before anything is probed.
  const clips = renderableClips(edl).map(({ clip }) => clip);
  await renderMusicOf(clips, opts).catch((err) => {
    throw err instanceof HttpError ? new RenderError(err.status, err.message) : err;
  });
  // Create an env to resolve composition EDLs so their inner files get probed.
  const env = createEnv();
  // The cutout files of clips drawn through their matte are footage too.
  const [probes, capabilities] = await Promise.all([
    probeSources(
      [...new Set([...renderSources(edl, env.compositionEdl.bind(env)), ...cutoutFiles(edl)])],
      opts,
    ),
    getCapabilities(),
  ]);
  if (!capabilities.libx264) throw new RenderError(503, 'This FFmpeg build has no libx264 encoder');
  const { words, warnings } = loadWords(edl);
  const waiting = [...cutoutWarnings(edl), ...generatedWarnings(edl)];
  return { probes, capabilities, words, warnings: [...warnings, ...waiting] };
}
