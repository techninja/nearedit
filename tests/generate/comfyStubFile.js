/**
 * The files the stand-in ComfyUI "generates": a picture or a short clip
 * made with FFmpeg at the size, length and rate the workflow asks for, and
 * named as ComfyUI's save nodes name theirs. Not a test file itself.
 * @module tests/generate/comfyStubFile
 */

import { execFile } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Make the file a save node would: a flat colour that follows the seed for
 * a picture, moving bars for a clip.
 * @param {Record<string, any>} prompt
 * @param {string} saver - The save node's id
 * @param {string} dir - The pretend output folder
 * @param {number} count - For the file's name
 * @returns {Promise<{ filename: string, subfolder: string, type: string }>}
 */
export async function makeFile(prompt, saver, dir, count) {
  const all = Object.values(prompt).map((node) => node.inputs);
  const sized = all.find((inputs) => typeof inputs.width === 'number') || {
    width: 512,
    height: 512,
  };
  const seed = all.find((inputs) => typeof inputs.seed === 'number')?.seed ?? 0;
  const video = prompt[saver].class_type === 'SaveVideo';
  const prefix = String(prompt[saver].inputs.filename_prefix || 'ComfyUI');
  const subfolder = prefix.includes('/') ? dirname(prefix) : '';
  const name = `${prefix.split('/').pop()}_${String(count).padStart(5, '0')}_`;
  const filename = `${name}.${video ? 'mp4' : 'png'}`;
  const target = join(dir, subfolder, filename);
  mkdirSync(dirname(target), { recursive: true });
  const size = `${sized.width}x${sized.height}`;
  const quiet = ['-v', 'error', '-nostdin', '-y', '-f', 'lavfi'];
  if (video) {
    const fps = all.find((inputs) => typeof inputs.fps === 'number')?.fps ?? 16;
    const source = [
      '-i',
      `testsrc2=size=${size}:rate=${fps}`,
      '-frames:v',
      String(sized.length || 16),
    ];
    const h264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'];
    await run('ffmpeg', [...quiet, ...source, ...h264, target]);
  } else {
    const colour = (Math.abs(seed * 2654435761) % 0xffffff).toString(16).padStart(6, '0');
    await run('ffmpeg', [
      ...quiet,
      '-i',
      `color=c=0x${colour}:s=${size}`,
      '-frames:v',
      '1',
      target,
    ]);
  }
  return { filename, subfolder, type: 'output' };
}
