#!/usr/bin/env node
/**
 * Run the test suite, write full output to /tmp/nearedit-test.log,
 * then print only the failure summary to stdout.
 * @module scripts/test-failures
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const LOG = '/tmp/nearedit-test.log';

const result = spawnSync(
  process.execPath,
  [join(ROOT, 'scripts', 'test.js'), ...process.argv.slice(2)],
  {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf-8',
  },
);

const out = (result.stdout || '') + (result.stderr || '');
writeFileSync(LOG, out);

// Extract failure blocks: the ✖ line + the next few lines of detail
const lines = out.split('\n');
const failures = [];
for (let i = 0; i < lines.length; i++) {
  if (/^\s*✖/.test(lines[i])) {
    const block = [lines[i]];
    // grab up to 6 following lines for the error detail, stop at next test result
    for (let j = i + 1; j < Math.min(i + 7, lines.length); j++) {
      if (/^\s*(✔|✖|▶|ℹ|not ok|ok \d)/.test(lines[j])) break;
      if (lines[j].trim()) block.push(lines[j]);
    }
    failures.push(block.join('\n'));
  }
}

// Deduplicate (the TAP runner repeats suite-level ✖ lines)
const seen = new Set();
const unique = failures.filter((f) => {
  const key = f.split('\n')[0].trim();
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

if (unique.length === 0) {
  console.log('✔ All tests passed.');
} else {
  console.log(`\n✖ ${unique.length} failure(s):\n`);
  console.log(unique.join('\n\n'));
}
console.log(`\nFull log: ${LOG}`);
process.exit(result.status ?? 1);
