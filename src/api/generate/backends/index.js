/**
 * The generators NearEdit can ask, behind one interface (`types.js`): the
 * stand-in card, ComfyUI, Ollama, and a program of the user's own. A
 * further one — a speech engine, a hosted service — is one more entry.
 * Contract: docs/app-spec/GENERATE.md § Generators.
 * @module api/generate/backends
 */

import { comfyui } from './comfyui.js';
import { command } from './command.js';
import { ollama } from './ollama.js';
import { standin } from './standin.js';

/** @typedef {import('./types.js').Backend} Backend */

/** @type {Readonly<Record<string, Backend>>} In the order the casual default tries them */
export const BACKENDS = Object.freeze({ standin, comfyui, ollama, command });

/**
 * @param {string} id
 * @returns {Backend|null}
 */
export const backendOf = (id) => (Object.hasOwn(BACKENDS, id) ? BACKENDS[id] : null);
