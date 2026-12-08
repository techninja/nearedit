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

/** @type {WeakMap<object, Map<string, number[]>>} Where each narration clip was written, by loaded document */
const written = new WeakMap();
const TIMES = ['timelineStart', 'timelineEnd', 'sourceIn', 'sourceOut'];

/**
 * @param {Finding} finding - Of `repairFindings`
 * @param {any[]} tracks - The raw `tracks`
 * @returns {boolean} True for what loading does to a generated clip by
 *   design: its file is its take's, its key is made anew, the takes found
 *   on disk are its takes — and narration is as long as what was said
 *   (`generatedFindings` says that in one line of its own)
 */
export function isGeneratesOwn(finding, tracks) {
  const at = /^tracks\[(\d+)\]\.clips\[(\d+)\]\.(.+)$/.exec(finding.path);
  const clip = at && tracks[Number(at[1])]?.clips?.[Number(at[2])];
  if (!clip?.generate || typeof clip.generate !== 'object') return false;
  if (clip.generate.kind === 'speech' && TIMES.includes(at[3])) return true;
  const found = /^has (\d+) entries, (\d+) were usable/.exec(finding.message);
  if (at[3] === 'generate.takes' && found) return Number(found[2]) > Number(found[1]);
  return ['sourceFile', 'placeholder', 'generate.key', 'generate.take'].includes(at[3]);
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
  const spans = generatedClips(edl)
    .filter(({ clip }) => clip.generate.kind === 'speech')
    .map(({ clip }) => /** @type {[string, number[]]} */ ([clip.clipId, spanOf(clip)]));
  written.set(out, new Map(spans));
  return { edl: out, ungenerated: generateNeeds(out) };
}

/** @param {any} clip @returns {number[]} Where it is on the timeline: start and end */
const spanOf = (clip) => [clip.timelineStart, clip.timelineEnd];
/** @param {number[]} span @returns {string} "12.933–27.833 s" */
const shown = (span) => `${span.map((time) => Number(time.toFixed(3))).join('–')} s`;

/**
 * Say which generated clips do not show what they describe, and which
 * narration clips are not where the document wrote them.
 * @param {any} edl - As `attachTakes` returned it
 * @returns {Finding[]} Warnings: a render shows such a clip as it is
 */
export function generatedFindings(edl) {
  const waiting = new Map(generateNeeds(edl).map((need) => [need.clipId, need]));
  /** @type {Finding[]} */
  const findings = [];
  edl.tracks.forEach((/** @type {any} */ track, /** @type {number} */ t) => {
    track.clips.forEach((/** @type {any} */ clip, /** @type {number} */ c) => {
      const was = written.get(edl)?.get(clip.clipId);
      if (was && spanOf(clip).some((time, i) => Math.abs(time - was[i]) > 1e-6))
        findings.push({
          ...{ path: `tracks[${t}].clips[${c}]`, level: 'warning' },
          message: `narration is as long as what was said: it plays at ${shown(spanOf(clip))} (the document says ${shown(was)})`,
        });
      const need = waiting.get(clip.clipId);
      if (!need) return;
      const nothing = !playingTake(clip.generate);
      // Narration stands in as silence, a picture as a card with its prompt.
      const said = clip.generate.kind === 'speech';
      const empty = said ? 'it is silent, and as long as a guess' : 'it shows nothing';
      const standin = said ? 'silence is heard in its place' : 'its card is shown';
      const message =
        need.state === 'stale'
          ? 'generated clip out of date: its take was made from an earlier description — "nearedit generate" makes a new one'
          : nothing
            ? `generated clip with nothing made yet: ${empty} — "nearedit generate" makes it, or its stand-in${said ? '' : ' card'}`
            : `generated clip still a stand-in: ${standin} — "nearedit generate" generates it`;
      findings.push({ path: `tracks[${t}].clips[${c}].generate`, level: 'warning', message });
    });
  });
  return findings;
}
