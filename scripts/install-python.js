#!/usr/bin/env node

/**
 * `npm run install-python` — create a Python venv, install the packages the
 * three built-in workers need, write the paths into .env.local, then probe
 * each worker to confirm it is ready.
 *
 * Local: node scripts/install-python.js [--venv <path>] [--force]
 * Remote: node scripts/install-python.js --ssh <host> [--force]
 * Exit: 0 all ready, 1 something failed, 2 bad arguments.
 * @module scripts/install-python
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from '../src/api/lib/config.js';
import { probeBuiltin } from '../src/api/cutout/probeBuiltin.js';
import { builtinProvider } from '../src/api/cutout/provider.js';
import { probeKokoro } from '../src/api/speech/engines/kokoro.js';
import { kokoroFiles } from '../src/api/speech/engines/kokoroFiles.js';
import { installPythonSsh } from './installPythonSsh.js';

const WORKERS_DIR = fileURLToPath(new URL('../workers', import.meta.url));
const ENV_LOCAL = fileURLToPath(new URL('../.env.local', import.meta.url));
const PACKAGES = ['onnxruntime', 'numpy', 'kokoro-onnx', 'faster-whisper'];
const args = process.argv.slice(2);
const venvAt = args.indexOf('--venv');
const sshAt = args.indexOf('--ssh');
const force = args.includes('--force');
const sshHost = sshAt >= 0 ? args[sshAt + 1] : null;
const venvDir = resolve(venvAt >= 0 ? args[venvAt + 1] : join(homedir(), 'nearedit-env'));

const known = new Set(['--venv', '--ssh', '--force']);
const unknown = args.find((a, i) => !known.has(a) && i !== venvAt + 1 && i !== sshAt + 1);
if (unknown || (sshAt >= 0 && !sshHost) || (venvAt >= 0 && !args[venvAt + 1])) {
  console.error('Usage: npm run install-python -- [--venv <path>] [--force]');
  console.error('       npm run install-python -- --ssh <host> [--force]');
  process.exit(2);
}

/** @param {string} text @param {string} key @param {string} value */
function setEnv(text, key, value) {
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  return re.test(text) ? text.replace(re, line) : text.trimEnd() + '\n' + line + '\n';
}

if (sshHost) installPythonSsh(sshHost, WORKERS_DIR, force);

const python = join(venvDir, 'bin', 'python3');
const pip = join(venvDir, 'bin', 'pip');

if (!existsSync(python) || force) {
  console.log(`Creating venv at ${venvDir} …`);
  if (spawnSync('python3', ['-m', 'venv', venvDir], { stdio: 'inherit' }).status !== 0) {
    console.error('python3 -m venv failed.');
    process.exit(1);
  }
} else {
  console.log(`Venv exists at ${venvDir}`);
}

console.log(`\nInstalling: ${PACKAGES.join(', ')} …`);
if (spawnSync(pip, ['install', '--upgrade', ...PACKAGES], { stdio: 'inherit' }).status !== 0) {
  console.error('pip install failed.');
  process.exit(1);
}

const existing = existsSync(ENV_LOCAL) ? readFileSync(ENV_LOCAL, 'utf8') : '';
let updated = setEnv(existing, 'FASTER_WHISPER_PYTHON', python);
if (!/^TRANSCRIBE_PROVIDER=/m.test(updated))
  updated = setEnv(updated, 'TRANSCRIBE_PROVIDER', 'faster-whisper');
if (existing !== updated) {
  writeFileSync(ENV_LOCAL, updated);
  console.log(`\nWrote to .env.local:\n  FASTER_WHISPER_PYTHON=${python}`);
} else {
  console.log('\n.env.local already up to date');
}

process.env.FASTER_WHISPER_PYTHON = python;
const { dataDir } = getConfig();
let allReady = true;

// Cutout and speech probes may report missing models — that is expected when
// install-cutout / install-speech have not run yet. Only fail on package errors.
process.stdout.write('\nProbing cutout (person_matte.py) … ');
const cutout = await probeBuiltin({ ...builtinProvider(), python });
const cutoutMissingModel = cutout.reason?.includes('No model');
if (cutout.reason && !cutoutMissingModel) {
  console.log(`not ready\n  ${cutout.reason}`);
  allReady = false;
} else console.log(cutoutMissingModel ? `model not yet installed` : `ready\n  ${cutout.detail}`);

process.stdout.write('\nProbing speech (speech.py / Kokoro) … ');
const speech = await probeKokoro({
  ...kokoroFiles({ dataDir, python, model: '', voices: '', chosen: false, threads: 0 }),
  python,
});
const speechMissingModel = !speech.available && speech.reason?.includes('No model');
if (!speech.available && !speechMissingModel) {
  console.log(`not ready\n  ${speech.reason}`);
  allReady = false;
} else console.log(speechMissingModel ? `model not yet installed` : `ready\n  ${speech.detail}`);

process.stdout.write('\nProbing transcription (faster_whisper_transcribe.py) … ');
const fwCheck = spawnSync(python, ['-c', 'import faster_whisper'], { encoding: 'utf8' });
if (fwCheck.status !== 0) {
  console.log(`not ready\n  ${python} has no faster_whisper: ${fwCheck.stderr.trim()}`);
  allReady = false;
} else {
  const ver = spawnSync(
    python,
    ['-c', 'import faster_whisper; print(faster_whisper.__version__)'],
    { encoding: 'utf8' },
  );
  console.log(`ready\n  faster-whisper ${ver.stdout.trim()} at ${python}`);
}

console.log(allReady ? '\nAll workers ready.' : '\nSome workers are not ready — see above.');
process.exit(allReady ? 0 : 1);
