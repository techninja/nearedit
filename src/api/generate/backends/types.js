/**
 * The one interface every generator has — the card, ComfyUI, Ollama, a
 * program of the user's, and whatever comes later (a speech engine, a
 * hosted service): say whether it is there and what it makes, and run one
 * request into a folder. Types only — nothing runs here.
 * Contract: docs/app-spec/GENERATE.md § Generators.
 * @module api/generate/backends/types
 */

/**
 * @typedef {Object} Availability
 * @property {boolean} available
 * @property {string} reason - Why not, and what to do; '' when available
 * @property {string} detail - What was found: a version, a device, a model
 * @property {string[]} makes - The kinds it can make: `image`, `video`, `speech`
 * @property {string} [model] - What a credit names, when the generator itself says
 * @property {string} [license]
 */

/**
 * @typedef {Object} RunContext
 * @property {string} dir - A folder of this run alone: the result is
 *   written into it, and it is removed afterwards whatever happens
 * @property {AbortSignal} signal - Fires when the job is cancelled: the
 *   generator is stopped too
 * @property {(fraction: number, message?: string) => void} onProgress - 0 … 1
 * @property {import('../presets.js').Loaded} loaded - The preset in use
 */

/**
 * @typedef {Object} RunResult
 * @property {string} file - What was made, inside `dir`, with the extension
 *   of what it is
 * @property {string} [model] - What the credit names, when it is not the preset's
 * @property {string} [license]
 * @property {string} [note] - What differs from what was asked
 * @property {Record<string, any>} [sidecar] - Written beside the finished
 *   file: the word timings of narration, for one
 */

/**
 * @typedef {Object} Backend
 * @property {string} id
 * @property {string} name - For messages
 * @property {string} setting - The environment variable that connects it
 * @property {(options?: { fresh?: boolean }) => Promise<Availability>} available
 * @property {(request: import('#utils/generate/types.js').GenerateRequest,
 *   context: RunContext) => Promise<RunResult>} run - Rejects with an
 *   `HttpError` that says in plain words what went wrong, or — when
 *   `signal` fired — with an error whose `killedBy` is `aborted`
 */

export {};
