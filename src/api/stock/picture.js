/**
 * What was fetched, looked at: whether it is a picture at all — by its
 * first bytes, never by what the sender calls it — and bringing one that
 * is wider than a project can use down to 3840 pixels.
 * @module api/stock/picture
 */

import { renameSync, rmSync } from 'node:fs';
import { probe, run } from '../lib/ffmpeg.js';

/** The pictures the bin, the preview and the render all read. */
export const PICTURE_EXTS = Object.freeze(['jpg', 'png', 'webp', 'gif']);

/**
 * @param {Buffer} bytes - The start of a file, or all of it
 * @returns {''|'jpg'|'png'|'webp'|'gif'} '' for anything that is not one of these pictures
 */
export function pictureKind(bytes) {
  if (bytes.length < 12) return '';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  const start = bytes.toString('latin1', 0, 12);
  if (start.startsWith('GIF87a') || start.startsWith('GIF89a')) return 'gif';
  return start.startsWith('RIFF') && start.endsWith('WEBP') ? 'webp' : '';
}

/**
 * Measure a picture file and, when it is wider than `widest`, replace it
 * with a rendition that wide. Only a JPEG or a PNG that needs no turning is
 * made smaller; anything else stays as it came.
 * @param {string} file - The picture; its name ends in its kind (`.jpg`)
 * @param {{ widest: number, signal?: AbortSignal }} options
 * @returns {Promise<{ width: number, height: number, shrunk: boolean } | null>} null when
 *   the file cannot be read as a picture
 */
export async function fitPicture(file, { widest, signal }) {
  const facts = await probe(file, { signal });
  if (!facts?.width || !facts.height) return null;
  const { width, height } = facts;
  const plain = /\.(jpg|png)$/.test(file) && !facts.rotation;
  if (width <= widest || !plain) return { width, height, shrunk: false };
  const smaller = file.replace(/\.(jpg|png)$/, '.fit.$1');
  const quality = file.endsWith('.jpg') ? ['-q:v', '2'] : [];
  const scale = `scale=${widest}:-2:flags=lanczos`;
  try {
    const args = ['-v', 'error', '-y', '-i', file, '-vf', scale, '-frames:v', '1', ...quality];
    await run('ffmpeg', [...args, smaller], { signal, timeout: 60_000 });
    const made = await probe(smaller, { signal });
    if (!made?.width) return { width, height, shrunk: false };
    renameSync(smaller, file);
    return { width: made.width, height: made.height, shrunk: true };
  } catch (err) {
    // A picture that cannot be made smaller is still a picture: it stays as it came.
    console.warn(`[stock] ${file} was not resized: ${err.message}`);
    return { width, height, shrunk: false };
  } finally {
    rmSync(smaller, { force: true });
  }
}
