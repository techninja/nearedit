#!/usr/bin/env node
/**
 * A pretend generator that speaks the `GENERATE_COMMAND` protocol
 * (version 1), for the tests: asked what it is, it names its kinds; asked
 * to generate, it writes a flat colour (a picture) or test bars (a clip)
 * with FFmpeg at `output` plus an extension, printing its progress. Flags
 * make it misbehave. It is also the example program of GENERATE-SETUP.md
 * in spirit: a real one calls a model where this calls FFmpeg.
 * @module tests/generate/fakeGenerator
 */

import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const flags = process.argv.slice(2);
const flag = (/** @type {string} */ name) => flags.includes(name);
const value = (/** @type {string} */ name, /** @type {string} */ fallback) =>
  flags.includes(name) ? flags[flags.indexOf(name) + 1] : fallback;
const say = (/** @type {object|string} */ line) =>
  void process.stdout.write(`${typeof line === 'string' ? line : JSON.stringify(line)}\n`);

let text = '';
for await (const chunk of process.stdin) text += chunk;
const request = JSON.parse(text);

if (request.probe) {
  if (flag('--mute')) process.exit(0);
  const kinds = value('--kinds', 'image').split(',');
  say({ kinds, model: 'Pretend Diffusion', license: 'MIT' });
  process.exit(0);
}

const delay = Number(value('--delay', '5'));
const steps = 4;
say('warming up');
for (let step = 1; step <= steps; step++) {
  await new Promise((resolve) => setTimeout(resolve, delay));
  say({ progress: step / steps, message: `step ${step} of ${steps}` });
}
if (flag('--fail')) {
  process.stderr.write('Traceback (most recent call last):\nRuntimeError: model file not found\n');
  process.exit(3);
}
if (flag('--nothing')) process.exit(0);

const { width, height, seed, frames, fps, output, kind } = request;
const quiet = ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi'];
if (flag('--wrong')) {
  writeFileSync(`${output}.png`, 'this is not a picture');
} else if (kind === 'video') {
  const source = [
    '-i',
    `testsrc2=size=${width}x${height}:rate=${fps}`,
    '-frames:v',
    String(frames),
  ];
  const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
  execFileSync('ffmpeg', [...quiet, ...source, ...h264, `${output}.mp4`]);
} else {
  const colour = (Math.abs(seed * 2654435761) % 0xffffff).toString(16).padStart(6, '0');
  const source = ['-i', `color=c=0x${colour}:s=${width}x${height}`, '-frames:v', '1'];
  execFileSync('ffmpeg', [...quiet, ...source, `${output}.png`]);
}
if (flag('--credit'))
  say({ model: 'Pretend Diffusion XL', license: 'CC0', note: 'made by a pretend program' });
