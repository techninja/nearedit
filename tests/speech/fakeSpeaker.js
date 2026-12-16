#!/usr/bin/env node
/**
 * A pretend speech program that speaks the `SPEECH_COMMAND` protocol
 * (version 1), for the tests: asked what it is, it names its kind and its
 * voices; asked to speak, it writes a tone a third of a second long for
 * each word at `output` plus an extension, printing its progress. Flags
 * make it misbehave. A real one calls a speech model where this calls
 * FFmpeg.
 * @module tests/speech/fakeSpeaker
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
  const kinds = value('--kinds', 'speech').split(',');
  const voices = flag('--voiceless')
    ? []
    : ['robin', { id: 'wren', name: 'Wren', language: 'en-GB' }];
  say({ kinds, model: 'Pretend Voice', license: 'MIT', voices });
  process.exit(0);
}

say('clearing its throat');
await new Promise((resolve) => setTimeout(resolve, Number(value('--delay', '5'))));
say({ progress: 0.5, message: `saying it as ${request.voice || 'itself'}` });
if (flag('--fail')) {
  process.stderr.write('Traceback (most recent call last):\nRuntimeError: no such voice file\n');
  process.exit(3);
}
if (flag('--nothing')) process.exit(0);

const words = String(request.text).split(/\s+/).filter(Boolean);
const each = 0.3 / request.speed;
const seconds = Math.max(0.3, words.length * each);
const ext = value('--format', 'wav');
if (flag('--wrong')) {
  writeFileSync(`${request.output}.wav`, 'this is not a sound');
} else {
  const tone = ['-f', 'lavfi', '-i', `sine=frequency=220:sample_rate=22050:duration=${seconds}`];
  execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-y', ...tone, `${request.output}.${ext}`]);
}
/** @type {Record<string, any>} */
const last = {};
if (flag('--timed'))
  last.words = words.map((word, i) => ({ word, start: i * each, end: i * each + each * 0.8 }));
if (flag('--credit'))
  Object.assign(last, {
    model: 'Pretend Voice 2',
    license: 'CC0',
    note: 'made by a pretend program',
  });
if (Object.keys(last).length) say(last);
