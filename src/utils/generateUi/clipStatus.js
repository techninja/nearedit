/**
 * Where a generated clip stands, in one honest line: a stand-in, being
 * generated (how far, or where in the queue), ready, out of date (and
 * what changed), failed (and why), cancelled — with what a person can do
 * next and, when nothing connected can make it, the server's reason. The
 * document says whether a take is there and what it is of
 * (`generateState`); the job of the clip says the rest. Pure and isomorphic.
 * @module utils/generateUi/clipStatus
 */

import { generateState } from '#utils/edl/index.js';
import { makerFor, wordsOf } from './can.js';
import { changedText } from './changed.js';
import { isMaking } from './state.js';

/** @typedef {import('./state.js').ClipJob} ClipJob */
/** @typedef {'standin'|'making'|'ready'|'stale'|'failed'|'cancelled'} Stage */

/**
 * @typedef {Object} ClipStatus
 * @property {Stage} stage
 * @property {string} text - The line
 * @property {number} progress - 0..100 while it is being made
 * @property {boolean} counted - The generator reports how far it is
 * @property {''|'generate'|'cancel'} action - What the person can do about it
 * @property {string} button - What that button says
 * @property {boolean} can - Something connected can make it now
 * @property {string} why - When nothing can: the server's reason
 */

/**
 * The line of a clip whose take is being made.
 * @param {ClipJob} job
 * @returns {string}
 */
export function makingText(job) {
  if (job.status === 'starting') return 'Starting…';
  if (job.status === 'queued') {
    if (!job.ahead) return 'Waiting for its turn…';
    const others = job.ahead === 1 ? '1 generation' : `${job.ahead} generations`;
    return `Waiting — ${others} before this one`;
  }
  const said = job.message && !/^\d+ ?%$/.test(job.message) ? ` · ${job.message}` : '';
  return `Generating — ${Math.round(job.progress)} %${said}`;
}

/**
 * The status of a generated clip.
 * @param {any} clip - A generated clip
 * @param {ClipJob|null|undefined} job - What is under way for it, or how it ended
 * @param {import('./state.js').Connected} connected
 * @param {string[]} [changed] - Out of date: the parts that changed
 *   (`whatChanged`), when the take's description is known
 * @returns {ClipStatus}
 */
export function statusOf(clip, job, connected, changed = []) {
  const state = generateState(clip);
  const maker = makerFor(connected, clip.generate);
  const { noun } = wordsOf(clip.generate.kind);
  // Until the server has answered nothing is said to be impossible.
  const can = maker.available || !connected.known;
  /** @type {Omit<ClipStatus, 'stage'|'text'>} */
  const base = {
    ...{ progress: 0, counted: false, action: 'generate', button: 'Generate' },
    ...{ can, why: can ? '' : maker.reason },
  };
  if (isMaking(job))
    return {
      ...base,
      ...{ stage: 'making', text: makingText(job), progress: job.progress },
      ...{ counted: job.status === 'running', action: 'cancel', button: 'Cancel' },
    };
  if (job?.status === 'error')
    return { ...base, stage: 'failed', text: `Failed — ${job.message}`, button: 'Try again' };
  if (job?.status === 'cancelled') {
    const kept = state === 'standin' ? 'nothing was generated' : 'the earlier take still plays';
    return { ...base, stage: 'cancelled', text: `Cancelled — ${kept}` };
  }
  if (state === 'ready') {
    const { takes, take } = clip.generate;
    const which = takes.length > 1 ? ` — take ${take + 1} of ${takes.length}` : '';
    return { ...base, stage: 'ready', text: `Ready${which}`, action: '', button: '' };
  }
  if (state === 'stale') {
    const what = changedText(changed) || 'its description changed since this take was made';
    return { ...base, stage: 'stale', text: `Out of date — ${what}`, button: 'Generate again' };
  }
  const nothing = can ? 'nothing generated yet' : `nothing connected can make this ${noun}`;
  return { ...base, stage: 'standin', text: `Stand-in — ${nothing}` };
}

/**
 * The generated clips of a document that a render would not show as
 * described: stand-ins, and clips that are out of date.
 * @param {any} doc
 * @returns {{ clipId: string, name: string, kind: string, state: 'standin'|'stale' }[]}
 */
export function clipsWaiting(doc) {
  const waiting = [];
  for (const track of doc?.tracks || []) {
    for (const clip of track.clips || []) {
      const state = generateState(clip);
      if (state !== 'standin' && state !== 'stale') continue;
      const name = clip.label || wordsOf(clip.generate.kind).noun;
      waiting.push({ clipId: clip.clipId, name, kind: clip.generate.kind, state });
    }
  }
  return waiting;
}
