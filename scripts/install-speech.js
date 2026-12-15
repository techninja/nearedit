#!/usr/bin/env node

/**
 * `npm run install-speech` — download the voice NearEdit's narration runs
 * (the Kokoro model as ONNX, Apache 2.0, 326 MB, and its voices, 28 MB)
 * into the data folder, make sure it loads, and say whether the Python it
 * will run in has what it needs. Run it once; NearEdit never downloads
 * anything by itself.
 *
 *   node scripts/install-speech.js [--force] [--model-url <url>] [--voices-url <url>]
 *
 * Exit status: 0 ready to speak, 1 the files could not be installed,
 * 2 bad arguments, 3 the files are installed but the Python side is not
 * ready (the last line says what to run).
 *
 * @module scripts/install-speech
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeKokoro } from '../src/api/speech/engines/kokoro.js';
import { VENV_FOLDER, VENV_PYTHON, kokoroFiles } from '../src/api/speech/engines/kokoroFiles.js';
import { installSpeech } from '../src/api/speech/install.js';
import { getSpeechSettings } from '../src/api/speech/settings.js';

const args = process.argv.slice(2);
/** @type {{ model?: string, voices?: string }} */
const urls = {};
let force = false;
for (let i = 0; i < args.length; i++) {
  const name = { '--model-url': 'model', '--voices-url': 'voices' }[args[i]];
  if (args[i] === '--force') force = true;
  else if (name && args[i + 1]) urls[/** @type {'model'|'voices'} */ (name)] = args[++i];
  else {
    console.error(
      'Usage: npm run install-speech -- [--force] [--model-url <url>] [--voices-url <url>]',
    );
    process.exit(2);
  }
}

// Behind a proxy Node only uses it when told to before it starts.
const proxied = process.env.HTTPS_PROXY || process.env.https_proxy;
if (proxied && !process.env.NODE_USE_ENV_PROXY) {
  const again = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...args], {
    stdio: 'inherit',
    env: { ...process.env, NODE_USE_ENV_PROXY: '1' },
  });
  process.exit(again.status ?? 1);
}

const settings = getSpeechSettings();

// Create a venv if SPEECH_PYTHON is not set and the venv is not there yet.
const venvDir = join(settings.dataDir, VENV_FOLDER);
const venvPython = join(venvDir, VENV_PYTHON);
if (!process.env.SPEECH_PYTHON && !existsSync(venvPython)) {
  console.log(`Creating venv at ${venvDir}`);
  const mk = spawnSync('python3', ['-m', 'venv', venvDir], { stdio: 'inherit' });
  if (mk.status !== 0) {
    console.error('Could not create a venv — set SPEECH_PYTHON to a Python 3 that has pip.');
    process.exit(1);
  }
  const pip = spawnSync(venvPython, ['-m', 'pip', 'install', '--quiet', 'kokoro-onnx'], {
    stdio: 'inherit',
  });
  if (pip.status !== 0) {
    console.error(`pip install kokoro-onnx failed in ${venvDir}`);
    process.exit(1);
  }
  console.log(`Installed kokoro-onnx into ${venvDir}`);
}

const worker = kokoroFiles(settings);

try {
  const installed = await installSpeech({
    dataDir: settings.dataDir,
    log: (line) => console.log(line),
    // The worker itself, with the Python it will run in, on the files in question.
    check: async (model, voices) => {
      const { reason, broken } = await probeKokoro({ ...worker, model, voices, chosen: false });
      return { reason, broken };
    },
    force,
    urls,
  });
  const provider = settings.provider.trim().toLowerCase();
  if (provider && !['auto', 'kokoro'].includes(provider))
    console.log(
      `Note: SPEECH_PROVIDER is ${provider} — NearEdit speaks with that, not with this model.`,
    );
  else if (worker.chosen && worker.model !== installed.model)
    console.log(
      `Note: SPEECH_MODEL is set — NearEdit reads ${worker.model}, not this file. Unset it to use this one.`,
    );
  process.exit(installed.ready ? 0 : 3);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
