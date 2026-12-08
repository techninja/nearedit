/**
 * A finished take enters the document: attached to every clip it is for,
 * without an undo step of its own — a finished job is not something a
 * person did, so undo steps over it and redo keeps it. A take with a
 * length (narration, a video) gives its clip that length; what follows
 * then moves or stays as the editor's ripple setting says. Takes finished
 * by jobs this page did not start (another tab, a job from before a
 * reload) are attached the same way.
 * @module utils/generateUi/attach
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { attachTake } from '#utils/edl/index.js';
import { findClip } from '#utils/edl/query.js';
import { commit, getDoc, inGesture } from '#utils/editor/session.js';
import { getView } from '#utils/editor/view.js';
import { onJobFinished } from '#utils/ui/jobCenter.js';
import { followed } from './request.js';

const RETRY_MS = 120;

/**
 * Attach a result to the clips it is for. A drag on the timeline is let
 * finish first: it works from the document it started with and would
 * throw the take away.
 * @param {any} made - The result of a `generate` job or of `POST /generate/standin`
 * @returns {Promise<boolean>} Resolves once it is in the document; false
 *   when no clip took it
 */
export function attachWhenIdle(made) {
  return new Promise((resolve) => {
    const attempt = () => {
      if (inGesture()) return void setTimeout(attempt, RETRY_MS);
      const { ripple, autoCrossfade } = getView();
      resolve(commit(attachTake(getDoc(), made, { ripple, autoCrossfade }), { record: false }));
    };
    attempt();
  });
}

/**
 * Put a take that was made earlier back on a clip that no longer holds it
 * — an undo went back past the moment it arrived. A clip that still holds
 * the take is left as it is: there a person chose another one.
 * @param {{ clipId: string }} need
 * @param {any} made
 * @returns {Promise<boolean>}
 */
export function restoreTake(need, made) {
  const clip = findClip(getDoc(), need.clipId)?.clip;
  const holds = (clip?.generate?.takes || []).some((take) => take.key === made.key);
  return !clip || holds ? Promise.resolve(false) : attachWhenIdle({ ...made, clipId: '' });
}

/**
 * Attach the takes of `generate` jobs of this project that finish, whoever
 * started them.
 * @returns {() => void} Stop
 */
export function watchGenerateJobs() {
  return onJobFinished((job) => {
    const { projectId } = store.get(ProjectState);
    if (job.type !== 'generate' || job.status !== 'complete' || job.projectId !== projectId) return;
    if (followed.has(job.id)) return; // the lifecycle attaches its own
    const made = job.result || {};
    if (typeof made.file === 'string' && typeof made.key === 'string') attachWhenIdle(made);
  });
}
