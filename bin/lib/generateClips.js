/**
 * The generated clips of a standalone document. What was generated for
 * them lives beside the document, in `.nearedit/generate/`, as a project
 * keeps it. Loading a document gives every generated clip the take it can
 * play — the one it names when that file is there, otherwise what is on
 * disk for its description (a result before a stand-in card) — and says
 * which clips are stand-ins, out of date, or have nothing yet. Nothing is
 * made here; `nearedit generate` makes what is missing (`generateMake.js`).
 * Reference: docs/app-spec/GENERATE.md § Command line.
 * @module bin/lib/generateClips
 */

import { existsSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { attachTake, generateNeeds, generateState, generatedClips } from '#utils/edl/index.js';
import { playGenerated } from '#utils/edl/generatedClip.js';
import { playingTake } from '#utils/generate/index.js';
import { findMade } from '../../src/api/generate/files.js';

/** @typedef {import('./repairs.js').Finding} Finding */
/** @typedef {ReturnType<typeof generateNeeds>[number]} Ungenerated - A clip a take is still to be made for */

/**
 * @param {Finding} finding - Of `repairFindings`
 * @param {any[]} tracks - The raw `tracks`
 * @returns {boolean} True for what loading does to a generated clip by
 *   design: its file is its take's, its key is made anew
 */
export function isGeneratesOwn(finding, tracks) {
  const at = /^tracks\[(\d+)\]\.clips\[(\d+)\]\.(.+)$/.exec(finding.path);
  const clip = at && tracks[Number(at[1])]?.clips?.[Number(at[2])];
  if (!clip?.generate || typeof clip.generate !== 'object') return false;
  return ['sourceFile', 'placeholder', 'generate.key'].includes(at[3]);
}

/**
 * Give the generated clips of a document their takes.
 * @param {any} edl - Normalised
 * @param {string} dir - The document's folder
 * @param {string[]} [folders] - The `--media` folders
 * @returns {{ edl: any, ungenerated: Ungenerated[] }} `ungenerated`: what
 *   is still a stand-in, out of date, or has nothing
 */
export function attachTakes(edl, dir, folders = []) {
  const roots = [dir, ...folders];
  const found = (/** @type {string} */ file) =>
    (isAbsolute(file) ? [file] : roots.map((root) => resolve(root, file))).find(existsSync);
  let out = edl;
  for (const { clip } of generatedClips(edl)) {
    // The takes the document names: those whose files are here, by their real paths.
    const { takes, take } = clip.generate;
    const playing = playingTake(clip.generate);
    const here = takes.flatMap((/** @type {any} */ one) => {
      const file = found(one.file);
      return file ? [{ ...one, file }] : [];
    });
    const index = Math.max(
      0,
      here.findIndex((/** @type {any} */ one) => one.key === playing?.key),
    );
    const block = { ...clip.generate, takes: here, take: here.length ? index : take };
    const held = playGenerated(clip, block, edl.fps);
    const swap = (/** @type {any} */ one) => (one.clipId === clip.clipId ? held : one);
    if (held !== clip)
      out = {
        ...out,
        tracks: out.tracks.map((/** @type {any} */ track) => ({
          ...track,
          clips: track.clips.map(swap),
        })),
      };
    // What is on disk for its description — unless what it names is exactly that already.
    if (generateState(held) === 'ready') continue;
    for (const made of roots.flatMap((root) => findMade(root, held.generate)))
      out = attachTake(out, { ...made, clipId: clip.clipId });
  }
  return { edl: out, ungenerated: generateNeeds(out) };
}

/**
 * Say which generated clips do not show what they describe.
 * @param {any} edl - As `attachTakes` returned it
 * @returns {Finding[]} Warnings: a render shows such a clip as it is
 */
export function generatedFindings(edl) {
  const waiting = new Map(generateNeeds(edl).map((need) => [need.clipId, need]));
  /** @type {Finding[]} */
  const findings = [];
  edl.tracks.forEach((/** @type {any} */ track, /** @type {number} */ t) => {
    track.clips.forEach((/** @type {any} */ clip, /** @type {number} */ c) => {
      const need = waiting.get(clip.clipId);
      if (!need) return;
      const nothing = !playingTake(clip.generate);
      const message =
        need.state === 'stale'
          ? 'generated clip out of date: its take was made from an earlier description — "nearedit generate" makes a new one'
          : nothing
            ? 'generated clip with nothing made yet: it shows nothing — "nearedit generate" makes it, or its stand-in card'
            : 'generated clip still a stand-in: its card is shown — "nearedit generate" generates it';
      findings.push({ path: `tracks[${t}].clips[${c}].generate`, level: 'warning', message });
    });
  });
  return findings;
}
