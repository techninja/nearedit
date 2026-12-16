#!/usr/bin/env node

/**
 * Makes a small project folder to try NearEdit on, from nothing but FFmpeg:
 * a narrated clip with a word-level transcript beside it, b-roll with hard
 * scene cuts, a portrait phone clip, a 120 BPM music bed and two stills.
 * The tests' end-to-end journey (tests/journey) runs on it.
 *
 * Usage: npm run test-project -- <folder>
 * @module scripts/make-test-project
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeSidecar } from '../src/api/lib/sidecar.js';
import { PIECES, SENTENCES, PAUSES } from './lib/testProjectParts.js';

/** @param {string[]} args - FFmpeg arguments after the common ones */
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

const PROBE = ['-v', 'quiet', '-show_entries', 'format=duration', '-of', 'csv=p=0'];

/** @param {string} file @returns {number} Its length, seconds */
const seconds = (file) => parseFloat(execFileSync('ffprobe', [...PROBE, file]).toString());

/** @returns {boolean} Whether this FFmpeg can synthesise speech */
const canSpeak = () =>
  /\bflite\b/.test(execFileSync('ffmpeg', ['-hide_banner', '-filters']).toString());

/**
 * One sentence as sound: spoken by FFmpeg's `flite` voice where it has one,
 * otherwise a hum of the length the sentence would take — the transcript
 * is written from the text either way.
 * @param {string} text
 * @param {string} file - The .wav to write
 * @param {boolean} spoken
 */
function say(text, file, spoken) {
  if (spoken) {
    writeFileSync(`${file}.txt`, text);
    ff([
      '-f',
      'lavfi',
      '-i',
      `flite=textfile=${file}.txt:voice=slt`,
      '-ar',
      '16000',
      '-ac',
      '1',
      file,
    ]);
    return;
  }
  const length = (text.split(/\s+/).length * 0.33).toFixed(2);
  const hum = `sine=f=170:d=${length},tremolo=f=5:d=0.8`;
  ff(['-f', 'lavfi', '-i', hum, '-ar', '16000', '-ac', '1', file]);
}

/**
 * The narration: the sentences with pauses between them, and when each
 * word is said (spread over its sentence by the words' lengths).
 * @param {string} tmp - A scratch folder
 * @returns {{ file: string, total: number, transcript: object }}
 */
function narration(tmp) {
  const spoken = canSpeak();
  const silence = (/** @type {number} */ length, /** @type {string} */ file) =>
    ff(['-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono', '-t', String(length), file]);
  const parts = [join(tmp, 'lead.wav')];
  silence(0.5, parts[0]);
  const words = [];
  const segments = [];
  let at = 0.5;
  SENTENCES.forEach((text, i) => {
    const voice = join(tmp, `s${i}.wav`);
    say(text, voice, spoken);
    const length = seconds(voice);
    const list = text.split(/\s+/);
    const letters = list.reduce((sum, word) => sum + word.length + 1, 0);
    let start = at;
    for (const word of list) {
      const share = (length * (word.length + 1)) / letters;
      const end = start + share * 0.92;
      words.push({ word, start: +start.toFixed(3), end: +end.toFixed(3), probability: 0.95 });
      start += share;
    }
    segments.push({ id: i, start: +at.toFixed(3), end: +(at + length).toFixed(3), text });
    const pause = join(tmp, `p${i}.wav`);
    silence(PAUSES[i], pause);
    parts.push(voice, pause);
    at += length + PAUSES[i];
  });
  const list = join(tmp, 'list.txt');
  writeFileSync(list, parts.map((part) => `file '${part}'`).join('\n'));
  const file = join(tmp, 'narration.wav');
  ff(['-f', 'concat', '-safe', '0', '-i', list, '-ar', '48000', '-ac', '2', file]);
  const transcriptProvider = spoken ? 'fixture' : 'fixture (no voice: FFmpeg has no flite)';
  const transcript = { transcript: words, segments, language: 'en', transcriptProvider };
  return { file, total: seconds(file), transcript };
}

/**
 * Make the project.
 * @param {string} folder - Where to; created when missing
 * @returns {{ folder: string, talk: string, duration: number, words: number, spoken: boolean }}
 *   `talk` is the narrated clip; its transcript is in the sidecar beside it
 */
export function makeTestProject(folder) {
  const dir = resolve(folder);
  mkdirSync(dir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'nearedit-test-project-'));
  try {
    const voice = narration(tmp);
    const talk = join(dir, 'talk.mp4');
    const picture = `testsrc2=s=1280x720:r=30:d=${voice.total}`;
    ff([
      ...['-f', 'lavfi', '-i', picture, '-i', voice.file],
      ...['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p'],
      ...['-c:a', 'aac', '-shortest', talk],
    ]);
    writeSidecar(talk, voice.transcript);
    for (const piece of PIECES) ff([...piece.args, join(dir, piece.file)]);
    writeFileSync(
      join(dir, 'script.md'),
      '# Park Adventure\n\n## Intro\nWelcome to the park.\n\n' +
        '## Story\nThe kids found a dog, and the dog found a stick.\n',
    );
    const words = /** @type {any} */ (voice.transcript).transcript.length;
    return { folder: dir, talk, duration: voice.total, words, spoken: canSpeak() };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const asked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (asked && !process.argv[2]) {
  console.error('Usage: npm run test-project -- <folder>');
  process.exitCode = 1;
} else if (asked) {
  const made = makeTestProject(process.argv[2]);
  console.log(`A test project of ${made.duration.toFixed(1)} s of narration in ${made.folder}`);
  if (!made.spoken) console.log('This FFmpeg has no flite filter: the narration is a hum.');
  console.log('Copy it only with `cp -a`: changed file times make its transcript out of date.');
}
