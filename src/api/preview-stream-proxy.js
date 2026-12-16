/**
 * Proxy generation for slow-to-decode preview sources.
 *
 * Sources that are expensive to seek (4K, AV1, HEVC, 10-bit) are transcoded
 * once to a 960×540 H.264 file next to the original. The preview stream then
 * decodes the proxy instead, reducing cold-seek cost from ~700ms to ~30ms.
 *
 * Proxy path: `<sourceFile>.nearedit-proxy.mp4`
 * A proxy is regenerated only when the source is newer than it.
 *
 * Server-side only.
 * @module api/preview-stream-proxy
 */

import { existsSync, statSync } from 'node:fs';
import { describeSource } from './render/sources.js';
import { transcode } from './preview-stream-transcode.js';

/** Proxy output resolution (width). Height is derived to preserve aspect ratio. */
const PROXY_WIDTH = 960;
/** Proxy output resolution (height). */
const PROXY_HEIGHT = 540;

/** Codecs that are slow to seek on this class of hardware. */
const SLOW_CODECS = new Set(['av1', 'hevc', 'vp9']);

/**
 * True when a source is likely to be slow to seek in preview.
 * Criteria: slow codec, or resolution > 1920×1080.
 * @param {any} probe - ffprobe result (from sidecar or lib/ffmpeg.js probe())
 * @returns {boolean}
 */
export function isSlowSource(probe) {
  if (!probe?.hasVideo) return false;
  if (SLOW_CODECS.has(probe.codec)) return true;
  const w = probe.width || 0;
  const h = probe.height || 0;
  return w > 1920 || h > 1920; // covers portrait 4K
}

/**
 * Path of the proxy file for a given source.
 * @param {string} sourceFile
 * @returns {string}
 */
export function proxyPath(sourceFile) {
  return `${sourceFile}.nearedit-proxy.mp4`;
}

/**
 * True when a proxy exists and is newer than the source.
 * @param {string} sourceFile
 * @returns {boolean}
 */
function proxyIsFresh(sourceFile) {
  const proxy = proxyPath(sourceFile);
  if (!existsSync(proxy)) return false;
  try {
    return statSync(proxy).mtimeMs >= statSync(sourceFile).mtimeMs;
  } catch {
    return false;
  }
}

/** In-flight transcode jobs keyed by source file path. */
const inFlight = new Map();

/**
 * Ensure a proxy exists for `sourceFile`. Returns the proxy path when ready,
 * or null when the source is not slow or the transcode fails.
 *
 * Concurrent calls for the same file share one transcode job.
 *
 * @param {string} sourceFile
 * @param {any} probe - ffprobe result
 * @returns {Promise<string|null>}
 */
export async function ensureProxy(sourceFile, probe) {
  if (!isSlowSource(probe)) return null;
  if (proxyIsFresh(sourceFile)) {
    console.log(`[preview-proxy] using cached proxy for ${sourceFile.split('/').pop()}`);
    return proxyPath(sourceFile);
  }
  if (inFlight.has(sourceFile)) return inFlight.get(sourceFile);
  console.log(`[preview-proxy] starting transcode: ${sourceFile.split('/').pop()}`);
  const job = transcode(sourceFile, proxyPath(sourceFile)).finally(() =>
    inFlight.delete(sourceFile),
  );
  inFlight.set(sourceFile, job);
  return job;
}

/**
 * Build a SourceInfo for a proxy file (always 960×540, H.264, bt709, no audio).
 * @returns {import('./render/sources.js').SourceInfo}
 */
export function proxySourceInfo() {
  return describeSource({
    hasVideo: true,
    hasAudio: false,
    width: PROXY_WIDTH,
    height: PROXY_HEIGHT,
    fps: null,
    codec: 'h264',
    pixFmt: 'yuv420p',
    rotation: 0,
    channels: 0,
  });
}
