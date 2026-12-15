#!/usr/bin/env node

/**
 * `npm run setup` — install NearEdit's optional extras in one place.
 *
 *   npm run setup              # same as "all"
 *   npm run setup -- all       # python venv + models + browser
 *   npm run setup -- python    # shared venv + onnxruntime, numpy, kokoro-onnx, faster-whisper
 *   npm run setup -- speech    # Kokoro model + voices (needs python first)
 *   npm run setup -- cutout    # MODNet matting model (needs python first)
 *   npm run setup -- whisper   # faster-whisper model download (needs python first)
 *   npm run setup -- browser   # Chromium for web-clip recording
 *
 * Exit: 0 all requested steps succeeded, 1 something failed.
 * @module scripts/setup
 */

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const node = process.execPath;
const env = {
  ...process.env,
  NODE_USE_ENV_PROXY: process.env.HTTPS_PROXY ? '1' : undefined,
  // Containers (CI, Docker) need no-sandbox for the browser probe
  WEB_CAPTURE_NO_SANDBOX: process.env.WEB_CAPTURE_NO_SANDBOX || '1',
};

const STEPS = {
  python: 'install-python.js',
  speech: 'install-speech.js',
  cutout: 'install-cutout.js',
  browser: 'install-browser.js',
};

// whisper is handled by install-python (it installs faster-whisper into the venv)
// but we keep it as an alias for python so `setup whisper` is intuitive.
const ALIASES = { whisper: 'python', all: Object.keys(STEPS) };

const arg = process.argv[2] || 'all';
const targets = ALIASES[arg] ?? (STEPS[arg] ? [arg] : null);

if (!targets) {
  console.error(
    `Unknown step "${arg}". Choose: ${[...Object.keys(STEPS), 'all', 'whisper'].join(', ')}`,
  );
  process.exit(1);
}

const steps = [targets].flat();
let failed = false;

for (const step of steps) {
  const script = join(ROOT, 'scripts', STEPS[step]);
  console.log(`\n── ${step} ──────────────────────────────────`);
  const result = spawnSync(node, [script, ...process.argv.slice(3)], {
    stdio: 'inherit',
    env,
    cwd: ROOT,
  });
  if (result.status !== 0) {
    console.error(`\n✖ ${step} failed (exit ${result.status})`);
    failed = true;
  } else {
    console.log(`\n✔ ${step} done`);
  }
}

process.exit(failed ? 1 : 0);
