#!/usr/bin/env node

/**
 * Remote (SSH) setup path for `npm run install-python`.
 * @module scripts/installPythonSsh
 */

import { spawnSync } from 'node:child_process';

const REMOTE_VENV = '~/nearedit-env';
const REMOTE_WORKERS = '~/nearedit/workers';

/**
 * Run a command over SSH, inheriting stdio.
 * @param {string} host @param {string} cmd
 */
function ssh(host, cmd) {
  return spawnSync('ssh', ['-o', 'BatchMode=yes', '--', host, cmd], { stdio: 'inherit' });
}

/**
 * Run a command over SSH, capturing output.
 * @param {string} host @param {string} cmd
 */
function sshOut(host, cmd) {
  return spawnSync('ssh', ['-o', 'BatchMode=yes', '--', host, cmd], { encoding: 'utf8' });
}

/**
 * Set up the remote host and print the .env.local lines to add.
 * @param {string} sshHost
 * @param {string} workersDir
 * @param {boolean} force
 */
export function installPythonSsh(sshHost, workersDir, force) {
  console.log(`Setting up ${REMOTE_VENV} on ${sshHost} …\n`);

  const venvCmd = force
    ? `python3 -m venv --clear ${REMOTE_VENV}`
    : `python3 -m venv ${REMOTE_VENV}`;
  if (ssh(sshHost, venvCmd).status !== 0) {
    console.error('venv creation failed.');
    process.exit(1);
  }

  console.log('\nInstalling faster-whisper …');
  if (ssh(sshHost, `${REMOTE_VENV}/bin/pip install --upgrade faster-whisper`).status !== 0) {
    console.error('pip install failed.');
    process.exit(1);
  }

  console.log('\nCopying workers/ …');
  if (ssh(sshHost, `mkdir -p ${REMOTE_WORKERS}`).status !== 0) {
    console.error('mkdir failed.');
    process.exit(1);
  }
  const scp = spawnSync(
    'scp',
    [
      '-o',
      'BatchMode=yes',
      `${workersDir}/faster_whisper_transcribe.py`,
      `${sshHost}:${REMOTE_WORKERS}/`,
    ],
    { stdio: 'inherit' },
  );
  if (scp.status !== 0) {
    console.error('scp failed.');
    process.exit(1);
  }

  process.stdout.write('\nProbing faster-whisper on remote … ');
  const probe = sshOut(
    sshHost,
    `${REMOTE_VENV}/bin/python3 -c "import faster_whisper; print(faster_whisper.__version__)"`,
  );
  if (probe.status !== 0) {
    console.log(`not ready\n  ${probe.stderr.trim()}`);
    process.exit(1);
  }
  console.log(
    `ready\n  faster-whisper ${probe.stdout.trim()} at ${sshHost}:${REMOTE_VENV}/bin/python3`,
  );

  console.log(`\nAdd to .env.local:\n`);
  console.log(`  TRANSCRIBE_PROVIDER=ssh`);
  console.log(`  HYDRA_HOST=${sshHost}`);
  console.log(
    `  TRANSCRIBE_SSH_COMMAND=${REMOTE_VENV}/bin/python3 ${REMOTE_WORKERS}/faster_whisper_transcribe.py`,
  );
  console.log(`  SERVER_HOST=<this machine's LAN IP>`);
  process.exit(0);
}
