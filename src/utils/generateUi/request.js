/**
 * A generated clip's conversation with the server: the stand-in card of a
 * description (at once), and the take of one — asked for as a job and
 * followed to its result. A job for the same description that is already
 * under way — begun before a reload, or in another tab — is followed
 * instead of asking a second time.
 * Contract: docs/app-spec/GENERATE.md § Server.
 * @module utils/generateUi/request
 */

import { api } from '#utils/api/http.js';
import { listJobs, runJob, waitForJob } from '#utils/api/jobs.js';
import { generateJobLabel, takeIsFor } from '#utils/generate/index.js';

/** @typedef {import('./needs.js').Need} Need */
/** @typedef {import('./state.js').ClipJob} ClipJob */
/** @typedef {import('#utils/api/jobs.js').JobSummary} JobSummary */

/** @type {Set<string>} Jobs this page started itself (`attach.js` leaves them to the lifecycle) */
export const followed = new Set();

/**
 * @param {string} projectId
 * @param {Need} need
 * @returns {object} The body of `POST /generate` and `/generate/standin`
 */
function bodyOf(projectId, need) {
  const { generate, width, height, fps, seconds, clipId, proxy } = need;
  return {
    projectId,
    generate,
    width,
    height,
    fps,
    seconds,
    clipId,
    ...(proxy && { proxy: true }),
  };
}

/**
 * Why the server refused, in its own words: the reason of each field it
 * names, or its sentence with what it adds.
 * @param {any} err - An `ApiError`, or anything thrown
 * @returns {string}
 */
export function reasonOf(err) {
  const fields = Object.values(err?.body?.fields || {}).filter(Boolean);
  if (fields.length) return fields.join('; ');
  const detail = typeof err?.body?.detail === 'string' ? err.body.detail : '';
  const said = String(err?.message || err);
  return detail && !said.includes(detail) ? `${said} — ${detail}` : said;
}

/**
 * What a job update says about the take being made. The generator's last
 * words are its message ("KSampler: 3 of 20").
 * @param {Partial<JobSummary>} job
 * @returns {Pick<ClipJob, 'status'|'progress'|'message'|'jobId'>}
 */
export function jobProgress(job) {
  const log = job.log || [];
  return {
    status: job.status === 'queued' ? 'queued' : 'running',
    progress: Math.round(job.progress || 0),
    message: job.status === 'queued' ? '' : String(log[log.length - 1] || ''),
    jobId: String(job.id || ''),
  };
}

/**
 * The stand-in card of a description: drawn at once, costs nothing.
 * @param {string} projectId
 * @param {Need} need
 * @returns {Promise<any>} As `attachTake` takes it, `standIn: true`
 */
export function requestCard(projectId, need) {
  return api('/generate/standin', { body: bodyOf(projectId, need) });
}

/**
 * A `generate` job of this description that is already queued or running
 * and that this page did not start itself. A job carries no more of its
 * description than its label.
 * @param {string} projectId
 * @param {Need} need
 * @returns {Promise<JobSummary|undefined>}
 */
async function underWay(projectId, need) {
  const label = generateJobLabel(need.generate);
  const jobs = await listJobs(projectId);
  return jobs.find(
    (job) =>
      job.type === 'generate' &&
      ['queued', 'running'].includes(job.status) &&
      job.label === label &&
      !followed.has(job.id),
  );
}

/**
 * The take of a description: generated now, found on disk (`cached`), or
 * taken from a job that was already making it.
 * @param {string} projectId
 * @param {Need} need
 * @param {{ signal?: AbortSignal, onProgress?: (patch: Partial<ClipJob>) => void }} [opts] -
 *   `signal` cancels the job on the server, and the generator with it
 * @returns {Promise<any>} The job's result, as `attachTake` takes it
 * @throws {Error} With the server's reason; `Cancelled` when `signal` fired
 */
export async function requestTake(projectId, need, opts = {}) {
  const { signal, onProgress } = opts;
  /** @param {JobSummary} job */
  const onUpdate = (job) => onProgress?.(jobProgress(job));
  const running = await underWay(projectId, need);
  if (running && !signal?.aborted) {
    const made = await waitForJob(running.id, { signal, onUpdate }).catch((err) => {
      if (signal?.aborted) throw err;
      return null; // it failed or was cancelled elsewhere: ask for our own
    });
    // A label is only the first words: the result says what it really was.
    if (made && (made.clipId === need.clipId || takeIsFor(need.generate, made))) return made;
  }
  /** @param {string} jobId */
  const onStart = (jobId) => {
    followed.add(jobId);
    onProgress?.({ status: 'queued', jobId });
  };
  return runJob('/generate', bodyOf(projectId, need), { signal, onUpdate, onStart });
}
