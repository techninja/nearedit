/**
 * The one interface every speech engine has — the built-in Kokoro worker,
 * a server that answers `/v1/audio/speech`, the voice of the operating
 * system, a program of the user's: say whether it is there and which
 * voices it has, and say one text into a folder. Types only.
 * Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/types
 */

/**
 * @typedef {Object} Voice
 * @property {string} id - What a clip's `generate.voice` holds
 * @property {string} name - For people: "Heart"
 * @property {string} language - BCP 47, "en-US"; '' when the engine does not say
 * @property {'female'|'male'|''} [gender]
 * @property {string} [grade] - kokoro: the model card's grade of the voice, A to F
 */

/**
 * @typedef {Object} EngineState
 * @property {boolean} available
 * @property {string} reason - Why not, and what to do; '' when available
 * @property {string} detail - What was found: versions, paths, an address
 * @property {string} model - What a credit names the engine as: "Kokoro"
 * @property {string} license - The licence of what speaks; '' when not known
 * @property {string} revision - What a key knows the engine by: its model,
 *   its version — another revision makes another file
 * @property {Voice[]} voices - Best first; empty when the engine cannot list them
 * @property {boolean} timings - It says when each word is heard
 */

/**
 * @typedef {Object} Spoken
 * @property {string} file - The sound, inside the run's folder
 * @property {import('#utils/generate/speech.js').SpokenWord[]|null} words - The
 *   engine's own timing of the words as typed; null when it has none
 * @property {string} [language] - What was spoken, as a transcript names it: "en"
 * @property {string} [model] - When it is not the engine's
 * @property {string} [license]
 * @property {string} [note] - What differs from what was asked
 */

/**
 * @typedef {Object} SpeakContext
 * @property {string} dir - A folder of this run alone, removed afterwards
 * @property {AbortSignal} [signal] - Fires when the job is cancelled
 * @property {(fraction: number, message?: string) => void} [onProgress] - 0 … 1
 */

/**
 * @typedef {Object} Engine
 * @property {string} id - `kokoro`, `openai`, `system`, `command`
 * @property {string} name - For messages
 * @property {string} setting - The environment variable that connects it
 * @property {(options?: { fresh?: boolean }) => Promise<EngineState>} state -
 *   Never throws
 * @property {(asked: { text: string, voice: string, speed: number }, context: SpeakContext) =>
 *   Promise<Spoken>} speak - Rejects with an `HttpError` that says in plain
 *   words what went wrong, or — when `signal` fired — with an error whose
 *   `killedBy` is `aborted`
 */

/**
 * @param {string} reason
 * @param {string} [detail]
 * @returns {EngineState} An engine that is not there
 */
export function unavailable(reason, detail = '') {
  return {
    ...{ available: false, reason, detail, model: '', license: '', revision: '' },
    ...{ voices: [], timings: false },
  };
}
