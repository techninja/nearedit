/**
 * Picking up after a reload. A generation runs at the server, so it
 * outlives the page that asked for it: when the editor opens, jobs of this
 * project that are still under way are followed again — a clip finds its
 * job by the job's label — and what finished meanwhile is attached to the
 * clips that still ask for exactly that.
 * Contract: docs/app-spec/GENERATE.md § Server, "A job is called…".
 * @module utils/generateUi/resume
 */

import { listJobs } from '#utils/api/jobs.js';
import { generateNeeds } from '#utils/edl/index.js';
import { getDoc } from '#utils/editor/session.js';
import { generateJobLabel, takeIsFor } from '#utils/generate/index.js';
import { attachWhenIdle } from './attach.js';

/** @typedef {import('#utils/api/jobs.js').JobSummary} JobSummary */

/**
 * What the jobs of a project mean for the clips that wait.
 * @param {JobSummary[]} jobs
 * @param {import('./needs.js').Need[]} needs
 * @returns {{ follow: string[], made: any[] }} `follow`: the clips whose
 *   take is being made right now; `made`: finished results a waiting clip
 *   asks for
 */
export function resumePlan(jobs, needs) {
  const mine = jobs.filter((job) => job.type === 'generate');
  const active = new Set(
    mine.filter((job) => ['queued', 'running'].includes(job.status)).map((job) => job.label),
  );
  /** @type {any[]} */
  const finished = mine.filter((job) => job.status === 'complete').map((job) => job.result || {});
  const usable = (/** @type {any} */ made) =>
    typeof made.file === 'string' && typeof made.key === 'string' && !made.standIn;
  return {
    follow: needs
      .filter((need) => active.has(generateJobLabel(need.generate)))
      .map((need) => need.clipId),
    made: finished.filter(
      (made) => usable(made) && needs.some((need) => takeIsFor(need.generate, made)),
    ),
  };
}

/**
 * Look at the server's jobs once and pick up what concerns the open document.
 * @param {string} projectId
 * @param {(clipIds: string[]) => unknown} follow - Follow the jobs of these clips
 * @returns {Promise<void>} Never rejects: a server that cannot be asked resumes nothing
 */
export async function resumeJobs(projectId, follow) {
  // A document in which nothing waits has nothing to pick up: the server is not asked.
  if (!projectId || !generateNeeds(getDoc()).length) return;
  try {
    const jobs = await listJobs(projectId);
    const plan = resumePlan(jobs, generateNeeds(getDoc()));
    // Attached by description alone: the clip a job was asked for may have moved on.
    for (const made of plan.made) await attachWhenIdle({ ...made, clipId: '' });
    if (plan.follow.length) follow(plan.follow);
  } catch (err) {
    console.warn('[generate] could not look for jobs under way:', err?.message || err);
  }
}
