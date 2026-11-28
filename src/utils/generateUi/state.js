/**
 * Where the generated clips of the open document stand outside the
 * document: for each clip a take is being made for — or could not be —
 * the job's state, and what the server has connected that can generate at
 * all. The document says the rest (`generateState(clip)`): a clip whose
 * take is what its description asks for needs nothing here. The inspector,
 * the Create tab, the timeline badge and the export dialog read this; only
 * the lifecycle (`runtime.js`) and `connected.js` write it.
 * @module utils/generateUi/state
 */

import { createObservable } from '#utils/ui/observable.js';

/**
 * The take of one clip, while it is being made or could not be.
 * @typedef {Object} ClipJob
 * @property {'starting'|'queued'|'running'|'error'|'cancelled'|'unavailable'} status
 * @property {number} progress - 0..100
 * @property {string} message - The generator's own words while it works;
 *   why it failed, or what is missing, afterwards
 * @property {string} jobId - '' until the server has started a job
 * @property {number} ahead - Generations that run before this one; 0 when it is next
 */

/**
 * What can narrate (`GET /api/speech/status`, `/speech/voices`).
 * @typedef {Object} SpeechStatus
 * @property {boolean} available
 * @property {string} engine - `kokoro`, `openai`, `system`, `command`; '' for none
 * @property {string} reason - What is missing, in the server's words
 * @property {string} voice - The voice a clip that names none gets
 * @property {{ id: string, name: string, language: string }[]} voices - Of the
 *   engine in use; may be empty for an engine that lists none
 * @property {{ id: string, name: string, available: boolean, reason: string,
 *   detail: string }[]} engines - Every engine the server knows, ready or not
 */

/**
 * What the server has that can generate (`GET /api/generate/status`).
 * @typedef {Object} Connected
 * @property {boolean} known - False until the server has answered once
 * @property {boolean} checking - A question is under way
 * @property {string} error - Why the server could not be asked
 * @property {any[]} backends - `{ id, name, setting, available, reason, detail, makes }`
 * @property {any[]} presets - `{ id, name, kind, backend, available, reason, knobs, inputs, … }`
 * @property {{ image: string, video: string }} defaults - The preset a clip without one gets
 * @property {SpeechStatus} speech
 */

/**
 * @typedef {Object} GenerateUi
 * @property {Record<string, ClipJob>} byClip - Keyed by clip id
 * @property {Connected} connected
 */

/** @type {SpeechStatus} */
export const NO_SPEECH = Object.freeze({
  ...{ available: false, engine: '', reason: '', voice: '', voices: [], engines: [] },
});

/** @type {Connected} */
export const UNKNOWN = Object.freeze({
  ...{ known: false, checking: false, error: '', backends: [], presets: [] },
  ...{ defaults: { image: '', video: '' }, speech: NO_SPEECH },
});

/** @type {import('#utils/ui/observable.js').Observable<GenerateUi>} */
export const generateUi = createObservable({ byClip: {}, connected: UNKNOWN });

/**
 * @param {ClipJob|null|undefined} job
 * @returns {boolean} True while a take is (about to be) made
 */
export const isMaking = (job) => ['starting', 'queued', 'running'].includes(job?.status);

/**
 * Say where the take of a clip stands, or that there is nothing to say.
 * @param {string} clipId
 * @param {ClipJob|null} job - null: made, or no longer wanted
 */
export function noteClip(clipId, job) {
  const { byClip } = generateUi.get();
  if (!job && !(clipId in byClip)) return;
  const next = { ...byClip };
  if (job) next[clipId] = job;
  else delete next[clipId];
  generateUi.set({ byClip: next });
}

/** Forget the jobs (the editor was opened, or a test starts). What is connected stays known. */
export function resetGenerateJobs() {
  generateUi.set({ byClip: {} });
}

/**
 * What is going on, in a sentence for people who cannot see the progress
 * bar. It changes when a generation starts, ends or fails, not with every
 * step.
 * @param {GenerateUi} ui
 * @returns {string} '' when nothing is being generated and nothing failed
 */
export function describeJobs(ui) {
  const jobs = Object.values(ui.byClip);
  const making = jobs.filter((job) => isMaking(job)).length;
  const failed = jobs.filter((job) => job.status === 'error').length;
  const clips = (/** @type {number} */ n) => (n === 1 ? '1 clip' : `${n} clips`);
  if (making) return `Generating ${clips(making)}`;
  return failed ? `Generating failed for ${clips(failed)}` : '';
}
