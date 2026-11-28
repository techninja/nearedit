/**
 * What a generated clip plays: its `generate` block decides its file — the
 * playing take's — and with it whether it is a placeholder, how long its
 * source is, and what credit it carries. Every operation on a generated
 * clip ends here, so the clip and its block never disagree.
 * Isomorphic and pure. Contract: docs/app-spec/GENERATE.md § In the document.
 * @module utils/edl/generatedClip
 */

import { checkGenerate, cleanGenerate, isGeneratedClip } from '#utils/generate/block.js';
import { generatedCredit, isGeneratedCredit } from '#utils/generate/credit.js';
import { playingTake } from '#utils/generate/takes.js';
import { refitWindow } from '#utils/web/field.js';
import { sameJson } from './jsonBag.js';

/** @typedef {import('./types.js').Clip} Clip */

/**
 * A clip with a block: its file, and its placeholder flag, follow the
 * playing take. Used when a document is read, where the time span is
 * settled afterwards.
 * @param {Clip} clip
 * @param {import('#utils/generate/types.js').GenerateBlock} generate - Clean
 * @returns {Clip}
 */
export function withGenerate(clip, generate) {
  const take = playingTake(generate);
  return { ...clip, generate, sourceFile: take ? take.file : '', placeholder: !take };
}

/**
 * The credit a clip carries once a take plays: a generated take names its
 * model and says it was generated; a stand-in owes nothing. A credit
 * somebody wrote by hand is never replaced.
 * @param {Clip} clip
 * @param {import('#utils/generate/takes.js').Take|null} take
 * @returns {Clip['credit']|undefined}
 */
function creditFor(clip, take) {
  if (clip.credit && !isGeneratedCredit(clip.credit)) return clip.credit;
  if (!take || take.standIn) return undefined;
  const { kind } = /** @type {any} */ (clip.generate);
  return generatedCredit({ kind, model: take.model, license: take.license }) || undefined;
}

/**
 * How long the source a clip was cut from is, as a clip can show it. A clip
 * lasts whole frames, so one that shows all of a take 1.863 s long stops at
 * 1.833 s (30 frames a second): that, not the take's own length, is what
 * "the whole of it" is judged against. Narration nothing was made for yet
 * is as long as a guess — it counts as whole, and its first take decides.
 * @param {Clip} clip - With the block it is about to play
 * @param {import('#utils/generate/takes.js').Take|null} before - The take it played
 * @param {number} fps
 * @returns {number} Seconds; NaN when there was no source to be the whole of
 */
function shownLength(clip, before, fps) {
  if (before && before.duration > 0)
    return Math.max(1, Math.floor(before.duration * fps + 1e-6)) / fps;
  const guessed = !before && /** @type {any} */ (clip.generate).kind === 'speech';
  return guessed ? clip.sourceOut : NaN;
}

/**
 * Give a generated clip a new block: the file, the placeholder flag and the
 * credit follow the take that plays now. A take with a length (a video,
 * narration) bounds the clip — a clip that showed the whole of the take it
 * played shows the whole of the new one, so its length follows; any other
 * keeps its window, brought inside what there is. A still leaves the
 * clip's time alone.
 * @param {Clip} clip - A generated clip
 * @param {any} block - Its new block; cleaned here, the key made anew
 * @param {number} fps
 * @returns {Clip} The clip itself when nothing changed
 */
export function playGenerated(clip, block, fps) {
  const generate = cleanGenerate(block);
  if (!generate) return clip;
  const before = playingTake(clip.generate);
  const take = playingTake(generate);
  /** @type {any} */
  const next = {
    ...withGenerate(clip, sameJson(generate, clip.generate) ? clip.generate : generate),
  };
  const credit = creditFor(next, take);
  if (credit) next.credit = sameJson(credit, clip.credit) ? clip.credit : credit;
  else delete next.credit;
  if (take && take.duration > 0) {
    const held = { ...next, sourceIn: Math.max(0, next.sourceIn) };
    Object.assign(next, refitWindow(held, shownLength(held, before, fps), take.duration, fps));
  }
  const keys = Object.keys(next);
  const same =
    keys.length === Object.keys(clip).length &&
    keys.every((key) => next[key] === /** @type {any} */ (clip)[key]);
  return same ? clip : next;
}

/**
 * Check a clip's `generate` block for `validateEdl`: clean, on a clip that
 * is not also a web, music or element clip, and playing its take.
 * @param {any} clip
 * @param {string} path - Path of the clip
 * @param {(path: string, message: string) => void} report
 */
export function checkGenerated(clip, path, report) {
  checkGenerate(clip.generate, `${path}.generate`, report);
  if (!isGeneratedClip(clip)) return;
  if (clip.web !== undefined || clip.music !== undefined || clip.element !== undefined)
    report(`${path}.generate`, 'a generated clip is not also a web, music or element clip');
  // What it plays is its playing take, or nothing yet.
  if (clip.sourceFile !== (playingTake(clip.generate)?.file ?? ''))
    report(`${path}.sourceFile`, "must be the file of the clip's playing take");
}
