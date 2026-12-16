/**
 * Finding the result of a finished workflow in ComfyUI's history: the file
 * the preset's output node saved. Nodes report what they saved as lists of
 * `{ filename, subfolder, type }` — pictures and ComfyUI's own video nodes
 * under `images`, some custom video nodes under `gifs`. Pure.
 * @module api/generate/backends/comfyui/output
 */

import { HttpError } from '../../../lib/httpErrors.js';
import { executionMessage } from './errors.js';

/** @typedef {import('./client.js').ComfyFile} ComfyFile */

/** The lists a node's output may name its files in, the likeliest first. */
const LISTS = ['images', 'gifs', 'videos', 'video', 'audio', 'files'];

/**
 * @param {any} output - One node's entry in `outputs`
 * @returns {ComfyFile[]} The files it names; what was saved before what was only shown
 */
function filesOf(output) {
  const files = LISTS.flatMap((name) => (Array.isArray(output?.[name]) ? output[name] : []))
    .filter((file) => typeof file?.filename === 'string' && file.filename)
    .map(({ filename, subfolder, type }) => ({ filename, subfolder: subfolder || '', type }));
  return [
    ...files.filter((file) => file.type !== 'temp'),
    ...files.filter((file) => file.type === 'temp'),
  ];
}

/**
 * The file a finished prompt made.
 * @param {any} entry - Its entry in ComfyUI's history: `{ outputs, status }`
 * @param {string} wanted - The preset's `output` node; '' for the first that saved a file
 * @returns {ComfyFile}
 * @throws {HttpError} 502 when the run ended in an error, or saved nothing
 */
export function pickFile(entry, wanted) {
  const status = entry?.status;
  if (status?.status_str === 'error') {
    const messages = Array.isArray(status.messages) ? status.messages : [];
    const failed = messages.find((message) => message?.[0] === 'execution_error');
    const stopped = messages.some((message) => message?.[0] === 'execution_interrupted');
    if (failed) throw new HttpError(502, executionMessage(failed[1]));
    throw new HttpError(
      502,
      stopped ? 'The run was interrupted in ComfyUI itself' : 'ComfyUI ended the run with an error',
    );
  }
  const outputs = entry?.outputs && typeof entry.outputs === 'object' ? entry.outputs : {};
  const nodes = wanted && outputs[wanted] ? [wanted] : Object.keys(outputs);
  const file = nodes.flatMap((node) => filesOf(outputs[node]))[0];
  if (file) return file;
  const where = wanted ? `node ${wanted}` : 'any node';
  throw new HttpError(
    502,
    `ComfyUI finished, but ${where} saved no file — is "output" in the preset the node that saves?`,
  );
}
