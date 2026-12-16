/**
 * FFmpeg transcode job for preview proxies.
 * Extracted from preview-stream-proxy.js.
 * Server-side only.
 * @module api/preview-stream-transcode
 */

import { spawn } from 'node:child_process';

const PROXY_WIDTH = 960;
const PROXY_HEIGHT = 540;

/**
 * Transcode `sourceFile` to a 960×540 H.264 proxy.
 * Returns the proxy path on success, null on failure.
 * @param {string} sourceFile
 * @param {string} out - destination path
 * @returns {Promise<string|null>}
 */
export function transcode(sourceFile, out) {
  const scale =
    `scale=${PROXY_WIDTH}:${PROXY_HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${PROXY_WIDTH}:${PROXY_HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p`;
  const args = [
    '-hide_banner',
    '-nostdin',
    '-loglevel',
    'error',
    '-nostats',
    '-i',
    sourceFile,
    '-an',
    '-vf',
    scale,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-g',
    '30',
    '-keyint_min',
    '30',
    '-movflags',
    '+faststart',
    '-y',
    out,
  ];
  return new Promise((resolve) => {
    const child = spawn('ffmpeg', args);
    let stderr = '';
    child.stderr.on('data', (c) => {
      stderr = (stderr + c).slice(-2000);
    });
    child.on('error', (err) => {
      console.error(`[preview-proxy] spawn error for ${sourceFile}: ${err.message}`);
      resolve(null);
    });
    child.on('close', (code) => {
      if (code === 0) {
        console.log(`[preview-proxy] proxy ready: ${out}`);
        resolve(out);
      } else {
        const tail = stderr.trim().split('\n').slice(-3).join(' | ');
        console.error(`[preview-proxy] transcode failed (${code}): ${tail}`);
        resolve(null);
      }
    });
  });
}
