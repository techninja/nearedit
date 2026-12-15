/**
 * Where the built-in engine finds what it runs: the worker script, the
 * Python that runs it, the Kokoro model and the voices file that goes with
 * it. Nothing is started here. Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/kokoroFiles
 */

import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSpeechSettings } from '../settings.js';

export const WORKER_SCRIPT = fileURLToPath(
  new URL('../../../../workers/speech.py', import.meta.url),
);
/** Where `npm run install-speech` puts the files inside the data folder. */
export const MODELS_FOLDER = 'models';
export const MODEL_FILE = 'kokoro-v1.0.onnx';
export const VOICES_FILE = 'voices-v1.0.bin';
/** Venv `npm run install-speech` creates beside the models. */
export const VENV_FOLDER = 'speech-venv';
/** The interpreter inside the venv, relative to its root. */
export const VENV_PYTHON = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
/**
 * Version of the worker's own part in the sound: how a text is cut into
 * passages, the pause between them. Raise it when the same text, voice and
 * model give another file: it is part of every key.
 */
export const WORKER_VERSION = 1;
const OWN_DATA = fileURLToPath(new URL('../../../../data', import.meta.url));

/**
 * @typedef {Object} KokoroFiles
 * @property {string} python - The interpreter (`SPEECH_PYTHON`)
 * @property {string} model - The ONNX model
 * @property {string} voices - The voices file
 * @property {boolean} chosen - The model's place was set with `SPEECH_MODEL`
 * @property {number} threads - 0: all cores
 */

/**
 * The files the built-in engine reads. `SPEECH_MODEL` names the model when
 * it is a path to an `.onnx` file — only that one then, also when it is
 * missing: the person chose it — otherwise the model is looked for in the
 * data folder, then in NearEdit's own (the command line runs from
 * anywhere). The voices file is `SPEECH_VOICES`, or lies beside the model.
 * @param {import('../settings.js').SpeechSettings} [settings]
 * @returns {KokoroFiles}
 */
export function kokoroFiles(settings = getSpeechSettings()) {
  const named = settings.model.trim();
  const chosen = /\.onnx$/i.test(named);
  // When NEAREDIT_DATA_DIR is set explicitly, trust it; otherwise also check OWN_DATA
  // so the CLI works from any directory.
  const searchDirs = process.env.NEAREDIT_DATA_DIR
    ? [settings.dataDir]
    : [settings.dataDir, OWN_DATA];
  const places = searchDirs.map((dir) => join(dir, MODELS_FOLDER, MODEL_FILE));
  const model = chosen ? resolve(named) : places.find((file) => existsSync(file)) || places[0];
  const voices = settings.voices.trim()
    ? resolve(settings.voices.trim())
    : join(dirname(model), VOICES_FILE);
  // Default to the venv install-speech creates in the data folder.
  const venv = join(settings.dataDir, VENV_FOLDER, VENV_PYTHON);
  const python =
    settings.python !== 'python3' ? settings.python : existsSync(venv) ? venv : settings.python;
  return { python, model, voices, chosen, threads: settings.threads };
}

/**
 * Why the worker failed, for the person who can fix it.
 * @param {any} err - What `run` threw: `code` is the worker's exit status
 * @param {KokoroFiles} files
 * @param {number} [waited] - Seconds it was given, for a timeout
 * @returns {{ status: number, reason: string, broken: boolean }} `broken`:
 *   the files are there and are not a model that loads
 */
export function kokoroFailure(err, { python, model, voices, chosen }, waited = 0) {
  const said = String(err?.stderr || err?.message || '').trim();
  const last = (said.split(/[\r\n]+/).pop() || '').replace(/^speech: /, '');
  const because = (/** @type {number} */ status, /** @type {string} */ reason) => ({
    ...{ status, reason, broken: err?.code === 5 },
  });
  if (err?.code === 'ENOENT')
    return because(
      503,
      `No Python at "${python}": set SPEECH_PYTHON to a Python 3 (3.10 to 3.13) that has kokoro-onnx.`,
    );
  if (err?.killedBy === 'timed out')
    return because(503, `Python at ${python} did not answer within ${waited} s.`);
  if (err?.code === 3) {
    const lacking = /missing module (\w+)/.exec(said)?.[1] || 'kokoro_onnx';
    return because(
      503,
      `Python at ${python} has no ${lacking}: ${python} -m pip install kokoro-onnx`,
    );
  }
  const install = chosen
    ? 'put the files there, or unset SPEECH_MODEL and run: npm run install-speech'
    : 'npm run install-speech';
  if (err?.code === 4) {
    const what = /no voices file/.test(said) ? `voices file at ${voices}` : `model at ${model}`;
    return because(503, `No ${what}: ${install}`);
  }
  if (err?.code === 5)
    return because(
      503,
      `Python says: ${last} — download it again: npm run install-speech -- --force`,
    );
  if (err?.code === 6 || err?.code === 7)
    return because(422, last[0].toUpperCase() + last.slice(1));
  return because(502, `The speech worker failed with ${python}: ${last || 'it said nothing'}`);
}
