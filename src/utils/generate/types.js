/**
 * Shapes of generated clips: the block a clip carries, a request as a
 * generator receives it, and the result of a finished job. Types only —
 * nothing runs here. Contract: docs/app-spec/GENERATE.md.
 * @module utils/generate/types
 */

/**
 * The description of a picture or a video.
 * @typedef {Object} PictureDescription
 * @property {'image'|'video'} kind
 * @property {string} prompt
 * @property {string} negative - What should not be in it
 * @property {string} preset - A preset's id; '' lets the server choose
 * @property {Record<string, number|string|boolean>} settings - Values of the preset's knobs
 * @property {number} seed
 * @property {string} start - A picture to begin from (image-to-video); '' for none
 */

/**
 * The description of narration (docs/app-spec/SPEECH.md).
 * @typedef {Object} SpeechDescription
 * @property {'speech'} kind
 * @property {string} text
 * @property {string} voice
 * @property {number} speed
 * @property {string} engine
 */

/**
 * The `generate` field of a clip.
 * @typedef {(PictureDescription | SpeechDescription) & {
 *   key: string, takes: import('./takes.js').Take[], take: number }} GenerateBlock
 *   `key`: the description's key on the basis of the playing take ('' while
 *   there is no take); `take`: the index of the take that plays
 */

/**
 * A request as a generator receives it: the description with everything
 * decided — the preset in use, the size, the length.
 * @typedef {Object} GenerateRequest
 * @property {string} kind
 * @property {string} key - Of the file this request makes
 * @property {string} basis - `basisText` of what it is made on
 * @property {Record<string, any>} description - As the clip holds it
 * @property {string} prompt
 * @property {string} negative
 * @property {number} seed
 * @property {string} start - Absolute path of the start picture; '' for none
 * @property {Record<string, any>} knobs - Every knob of the preset with its value
 * @property {number} width - Pixels to ask the generator for
 * @property {number} height
 * @property {number} frames - 0 for a still
 * @property {number} fps - Of the generated clip; 0 for a still
 * @property {number} seconds - `frames / fps`; 0 for a still
 * @property {string} backend
 * @property {string} preset - The id of the preset in use
 * @property {string[]} notes - What was decided differently from what was
 *   asked: a shorter clip, another size
 */

/**
 * The result of a `generate` job, and of `POST /generate/standin`.
 * @typedef {Object} Made
 * @property {string} file - `<project>/.nearedit/generate/<key>.<ext>`
 * @property {string} key
 * @property {string} kind
 * @property {number} width - Of the file
 * @property {number} height
 * @property {number} duration - Seconds; 0 for a still
 * @property {number} seed
 * @property {string} backend
 * @property {string} preset - The preset that was used; '' for a stand-in
 * @property {boolean} cached - True when nothing had to be made
 * @property {boolean} standIn
 * @property {string} basis
 * @property {string} model - What the credit names; '' when not known
 * @property {string} license
 * @property {string} note - What differs from what was asked; '' usually
 * @property {string} clipId - As the request named it; '' otherwise
 */

/**
 * A preset header, read (`readPreset`): which inputs of a workflow NearEdit
 * fills, the knobs to show, and what the generator can make.
 * @typedef {Object} Preset
 * @property {string} id - Also the name of its folder
 * @property {string} name
 * @property {'image'|'video'} kind
 * @property {'comfyui'|'ollama'|'command'} backend
 * @property {string} workflow - comfyui: the workflow file beside the header
 * @property {Record<string, [string, string] | [string, string][]>} inputs -
 *   NearEdit's fields (`prompt`, `negative`, `seed`, `width`, `height`,
 *   `frames`, `fps`, `start`) → `[node id, input name]`, or several of them
 * @property {string} output - The node whose file is the result; '' the first that saved one
 * @property {import('./size.js').Limits} limits
 * @property {Record<string, import('./knobs.js').Knob>} knobs
 * @property {string} model - The name a credit carries
 * @property {string} license - What the model's licence is called
 * @property {string[]} requires - What must be installed in the generator
 * @property {string} note - For the person: what is known about this preset
 */

export {};
