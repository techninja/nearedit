/**
 * Sound files of generated speech: bringing whatever an engine wrote —
 * AIFF from `say`, a streamed WAV from a server, an MP3 from a program —
 * into one plain form, and the silence that stands in for narration until
 * it is made.
 * @module api/speech/sound
 */

import { writeFileSync } from 'node:fs';
import { run } from '../lib/ffmpeg.js';
import { HttpError } from '../lib/httpErrors.js';

/** The silence of a stand-in: nothing in it needs more. */
const SILENCE_RATE = 8000;

/**
 * Write what an engine made as 16-bit PCM in a WAV file, with a header that
 * says how long it is. This also proves that it is sound at all.
 * @param {string} input - What the engine wrote
 * @param {string} output - A `.wav` path
 * @param {{ signal?: AbortSignal, what?: string }} [options] - `what`: the
 *   engine, for the message
 * @returns {Promise<string>} `output`
 * @throws {HttpError} 502 when the input is not a sound file
 */
export async function toWav(input, output, { signal, what = 'The speech engine' } = {}) {
  const args = ['-v', 'error', '-nostdin', '-y', '-i', input, '-vn', '-sn', '-dn'];
  try {
    await run('ffmpeg', [...args, '-c:a', 'pcm_s16le', output], { signal });
  } catch (err) {
    if (err.killedBy === 'aborted') throw err;
    const said = String(err.stderr || err.message)
      .trim()
      .split('\n')
      .pop();
    throw new HttpError(502, `${what} did not answer with a sound file`, { detail: said });
  }
  return output;
}

/**
 * Write a silent WAV file.
 * @param {string} file
 * @param {number} seconds
 * @returns {string} `file`
 */
export function writeSilence(file, seconds) {
  const samples = Math.max(1, Math.round(seconds * SILENCE_RATE));
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + samples * 2, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16); // the format chunk's length
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // one channel
  header.writeUInt32LE(SILENCE_RATE, 24);
  header.writeUInt32LE(SILENCE_RATE * 2, 28); // bytes a second
  header.writeUInt16LE(2, 32); // bytes a sample
  header.writeUInt16LE(16, 34); // bits a sample
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(samples * 2, 40);
  writeFileSync(file, Buffer.concat([header, Buffer.alloc(samples * 2)]));
  return file;
}
