/**
 * The shared Python venv that `npm run setup python` creates at
 * `~/nearedit-env`. All three workers (speech, cutout, transcription)
 * use it as their Python fallback when no explicit `*_PYTHON` env var
 * is set. Nothing is started here.
 * @module api/lib/sharedVenv
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

/** Relative path to the interpreter inside a venv. */
export const VENV_PYTHON = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';

/** Absolute path to the venv interpreter, or null when it is not installed. */
export const sharedVenv = (() => {
  const p = join(homedir(), 'nearedit-env', VENV_PYTHON);
  return existsSync(p) ? p : null;
})();
