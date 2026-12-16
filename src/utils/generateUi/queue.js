/**
 * Where a clip is in the queue. The server generates one thing at a time,
 * so a job that waits has others before it: how many is read from the job
 * list the editor already follows, and kept current while they finish.
 * Contract: docs/app-spec/GENERATE.md § Limits, "One generation at a time".
 * @module utils/generateUi/queue
 */

import { jobState } from '#utils/ui/jobCenter.js';
import { generateUi, noteClip } from './state.js';

/** @typedef {import('./state.js').ClipJob} ClipJob */
/** @typedef {import('#utils/api/jobs.js').JobSummary} JobSummary */

/**
 * How many generations run before a job: the one running and those queued
 * earlier, in any project — they share the generator.
 * @param {JobSummary[]} jobs
 * @param {string} jobId
 * @returns {number} 0 when it is next, running, or not known
 */
export function aheadOf(jobs, jobId) {
  const mine = jobs.find((job) => job.id === jobId);
  if (!mine || mine.status !== 'queued') return 0;
  return jobs.filter(
    (job) =>
      job.type === 'generate' &&
      job.id !== jobId &&
      (job.status === 'running' || (job.status === 'queued' && job.createdAt <= mine.createdAt)),
  ).length;
}

/**
 * Publish where a clip stands, with its place in the queue.
 * @param {string} clipId
 * @param {ClipJob|null} job
 */
export function noteWithQueue(clipId, job) {
  const ahead = job?.jobId ? aheadOf(jobState.get().jobs, job.jobId) : 0;
  noteClip(clipId, job && { ...job, ahead });
}

/**
 * Keep the places in the queue current while other jobs start and finish.
 * @returns {() => void} Stop
 */
export function watchQueue() {
  return jobState.subscribe(({ jobs }) => {
    for (const [clipId, job] of Object.entries(generateUi.get().byClip)) {
      if (!job.jobId || (job.status !== 'queued' && !job.ahead)) continue;
      const ahead = aheadOf(jobs, job.jobId);
      if (ahead !== job.ahead) noteClip(clipId, { ...job, ahead });
    }
  });
}
