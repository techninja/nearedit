/**
 * Running a program of the user's for one request: started with an
 * argument array (never a shell), given one JSON object on its standard
 * input, read line by line on its standard output, and stopped — politely,
 * then for good — when the request is cancelled or takes too long.
 * @module api/generate/backends/commandProcess
 */

import { spawn } from 'node:child_process';
import { splitCommand } from '../../cutout/provider.js';
import { HttpError } from '../../lib/httpErrors.js';
import { aborted } from '../errors.js';

/** A program that was told to stop gets this long before it is killed. */
const GRACE_MS = 3000;

/**
 * @param {string} tail - What a program wrote on its standard error
 * @returns {string} Its last lines, as one
 */
const lastWords = (tail) =>
  tail
    .trim()
    .split(/[\r\n]+/)
    .slice(-4)
    .join(' | ');

/**
 * Run a command line with a request.
 * @param {string} command - As `GENERATE_COMMAND` holds it: a program and
 *   its arguments; quotes keep blanks together
 * @param {object} request - Written to its standard input as JSON
 * @param {{ signal?: AbortSignal, timeout?: number, onLine?: (line: string) => void,
 *   name?: string }} [options] - `timeout`: milliseconds it may take, 0 for as long as it takes
 * @returns {Promise<{ lines: string[] }>} What it printed, when it exits with 0
 * @throws {Error} An `HttpError` — 503 when it cannot be started, 502 when
 *   it fails or takes too long, with its last words — or `aborted()`
 */
export function runCommand(command, request, options = {}) {
  const { signal, timeout = 0, onLine, name = 'GENERATE_COMMAND' } = options;
  const [cmd, ...args] = splitCommand(command);
  return new Promise((resolve, reject) => {
    if (!cmd) return reject(new HttpError(503, `${name} is empty`));
    if (signal?.aborted) return reject(aborted());
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    /** @type {string[]} */
    const lines = [];
    let [pending, tail, why] = ['', '', ''];
    /** @type {NodeJS.Timeout[]} */
    const timers = [];
    const stop = (/** @type {string} */ reason) => {
      why ||= reason;
      child.kill('SIGTERM');
      timers.push(setTimeout(() => child.kill('SIGKILL'), GRACE_MS));
    };
    const cancel = () => stop('aborted');
    signal?.addEventListener('abort', cancel, { once: true });
    if (timeout > 0) timers.push(setTimeout(() => stop('late'), timeout));
    child.stdout.on('data', (chunk) => {
      const parts = (pending + chunk).split(/\r?\n/);
      pending = parts.pop() || '';
      for (const line of parts.filter((text) => text.trim())) {
        lines.push(line);
        onLine?.(line);
      }
    });
    child.stderr.on('data', (chunk) => {
      tail = (tail + chunk).slice(-4000);
    });
    // A program that does not read its input shows as EPIPE: its exit says the rest.
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(request));
    const done = (/** @type {Error|null} */ err) => {
      timers.forEach(clearTimeout);
      signal?.removeEventListener('abort', cancel);
      if (err) reject(err);
      else resolve({ lines: pending.trim() ? [...lines, pending] : lines });
    };
    child.on('error', (err) =>
      done(new HttpError(503, `${name} cannot be started (${cmd}): ${err.message}`)),
    );
    child.on('close', (code) => {
      const said = lastWords(tail) || lines.slice(-1)[0] || 'it printed nothing';
      if (why === 'aborted') return done(aborted());
      if (why === 'late')
        return done(new HttpError(502, `${name} did not finish in ${timeout / 1000} s: ${said}`));
      if (code === 0) return done(null);
      done(new HttpError(502, `${name} failed (exit code ${code}): ${said}`));
    });
  });
}

/**
 * @param {string} line
 * @returns {Record<string, any>|null} The object a line holds; null for any other line
 */
export function jsonLine(line) {
  if (!line.trim().startsWith('{')) return null;
  try {
    const value = JSON.parse(line);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null; // a line of ordinary words: shown as a message
  }
}
