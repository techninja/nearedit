/**
 * The life of generated clips in the running editor: the lifecycle
 * (`lifecycle.js`) wired to the edit session, the server and the job list.
 * While the editor is open it keeps the stand-in cards drawn, follows the
 * jobs a person asked for and attaches their takes; the inspector, the
 * Create tab, the timeline badge and the export dialog read `generateUi`
 * and call the few functions here. Started by `<generate-watch>`, which
 * the editor page mounts.
 * @module utils/generateUi/runtime
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { generateNeeds } from '#utils/edl/index.js';
import { getDoc, inGesture, onDocChange } from '#utils/editor/session.js';
import { announce } from './announce.js';
import { attachWhenIdle, restoreTake, watchGenerateJobs } from './attach.js';
import { makerFor } from './can.js';
import { checkConnected, connected } from './connected.js';
import { createLifecycle } from './lifecycle.js';
import { noteWithQueue, watchQueue } from './queue.js';
import { reasonOf, requestCard, requestTake } from './request.js';
import { resumeJobs } from './resume.js';
import { generateUi, resetGenerateJobs } from './state.js';

/** How often `generateWaiting` looks whether everything has ended, ms. */
const SETTLE_MS = 250;

/** @type {ReturnType<typeof createLifecycle>|null} */
let lifecycle = null;

/** @returns {string} The open project */
const projectId = () => store.get(ProjectState).projectId;

/**
 * Ask the server for a take; what it refuses comes back as its reason. A
 * server that says nothing connected can make it is asked what is
 * connected now, so everything that shows it is right again.
 * @type {import('./flight.js').LifecycleDeps['make']}
 */
async function make(need, watch) {
  try {
    return await requestTake(projectId(), need, watch);
  } catch (err) {
    if (/** @type {any} */ (err)?.status === 503) checkConnected(true);
    throw new Error(reasonOf(err), { cause: err });
  }
}

/**
 * Start looking after the open document's generated clips.
 * @param {{ delay?: number }} [opts] - `delay`: how long the document must
 *   be quiet before it is looked at, ms (tests)
 * @returns {() => void} Stop: jobs under way carry on at the server and are
 *   found again when the editor is next opened
 */
export function startGenerating(opts = {}) {
  lifecycle?.stop();
  resetGenerateJobs();
  const mine = createLifecycle({
    needs: () => (projectId() ? generateNeeds(getDoc()) : []),
    busy: inGesture,
    make,
    card: (need) => requestCard(projectId(), need),
    attach: attachWhenIdle,
    restore: (need, made) => void restoreTake(need, made),
    // A server that could not be asked is asked for the take itself: it says what is wrong.
    available: async (need) => {
      const status = await connected();
      return status.known ? makerFor(status, need.generate) : { available: true, reason: '' };
    },
    ...{ note: noteWithQueue, announce, delay: opts.delay },
  });
  lifecycle = mine;
  const stops = [onDocChange(() => mine.schedule()), watchGenerateJobs(), watchQueue()];
  mine.schedule(0);
  resumeJobs(projectId(), (clipIds) => mine.generate(clipIds));
  return () => {
    for (const stop of stops) stop();
    mine.stop();
    if (lifecycle === mine) lifecycle = null;
  };
}

/**
 * Generate what these clips still lack — a clip that shows a stand-in, or
 * is out of date. Asking again for what is under way asks nothing new.
 * @param {string[]} [clipIds] - Default: every clip that waits
 * @returns {number} How many requests that makes; 0 when nothing waits
 */
export const generateClips = (clipIds) => lifecycle?.generate(clipIds) ?? 0;

/** Stop making the take of a clip. @param {string} clipId */
export const cancelGenerate = (clipId) => lifecycle?.cancel(clipId);

/** A person removed a take: it is not put back by itself. @param {string} takeKey */
export const forgetTake = (takeKey) => lifecycle?.forget(takeKey);

/**
 * Generate everything the document still waits for — also what failed or
 * was cancelled — and tell when the last of it has ended, one way or
 * another. When something that waits cannot be made by what is known to be
 * connected, the server is first asked what is connected now.
 * @returns {Promise<void>}
 */
export async function generateWaiting() {
  const { connected: known } = generateUi.get();
  const blocked = (/** @type {any} */ need) => !makerFor(known, need.generate).available;
  if (!known.known || generateNeeds(getDoc()).some(blocked)) await checkConnected(true);
  const running = lifecycle;
  running?.generate();
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      if (lifecycle === running && running && !running.idle()) return;
      clearInterval(timer);
      resolve(undefined);
    }, SETTLE_MS);
  });
}
