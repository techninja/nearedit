/**
 * Per-frame render helpers for the preview stream.
 * `collectFootage` / `collectStills` mirror what the compositor calls so
 * footage is decoded before `renderFrame` runs. `renderOneFrame` and
 * `renderOneFrameCached` are the two entry points used by the queue and
 * the fill job.
 * Server-side only.
 * @module api/preview-stream-render
 */

import { renderFrame } from './compose/renderFrame.js';
import { frameHash } from './preview-stream-cache.js';
import { collectFootage, collectStills } from './preview-stream-footage.js';

/** Set DEBUG=preview to get per-frame server logs. */
const DEBUG = process.env.DEBUG?.includes('preview');
const log = (...args) => {
  if (DEBUG) console.log('[preview-stream]', ...args);
};

/**
 * Render one frame and return the JPEG buffer + timing metadata.
 * `fillHosts` / `fillDecoders` are passed by the fill job so it uses its
 * own isolated resources; the on-demand path omits them and uses session's.
 * @param {import('./preview-stream.js').Session} session
 * @param {number} time
 * @param {number} [slot]
 * @param {any[]} [fillHosts]
 * @param {any} [fillDecoders]
 */
export async function renderOneFrame(session, time, slot = 0, fillHosts, fillDecoders) {
  const { edl, width, height, sources } = session;
  const hosts = fillHosts ?? session.hosts;
  const decoders = fillDecoders ?? session.decoders;
  const host = hosts[slot] ?? hosts[0];
  const out = { width, height };

  const visible = collectFootage(edl, time, host.env, sources, out, session.proxies);
  log(
    `t=${time.toFixed(3)} slot=${slot} visible=${visible.length}${visible.map((v) => ' ' + v.sourceFile.split('/').pop() + '@' + v.sourceTime.toFixed(2)).join('')}`,
  );

  const t0 = performance.now();
  /** @type {Map<string, import('./render/canvas/host.js').FrameSource>} */
  const frameSources = new Map();
  const fps = edl.fps || 30;
  await Promise.all(
    visible.map(async ({ clipId, sourceFile, size, args, sourceTime }) => {
      const frameIdx = Math.round(sourceTime * fps);
      const pixels = await decoders.read(sourceFile, frameIdx, slot, {
        args,
        width: size.width,
        height: size.height,
      });
      if (pixels) {
        const src = host.frameSource(size.width, size.height);
        host.frames.set(clipId, src.put(pixels));
        frameSources.set(clipId, src);
        log(`  decoded ${sourceFile.split('/').pop()} frame=${frameIdx} slot=${slot}`);
      } else {
        log(`  WARN: no pixels from ${sourceFile.split('/').pop()} frame=${frameIdx}`);
      }
    }),
  );
  const tDecode = performance.now();

  const stillPaths = [];
  collectStills(edl, time, host.env, stillPaths);
  if (stillPaths.length) await host.load(stillPaths);

  const canvas = renderFrame(edl, time, { width, height, env: host.env });
  const tCompose = performance.now();
  const jpeg = canvas.toBuffer('image/jpeg', { quality: 85 });
  const tEncode = performance.now();

  for (const { clipId } of visible) {
    host.frames.delete(clipId);
    const src = frameSources.get(clipId);
    if (src) host.release(src);
  }

  const ms = {
    decode: Math.round(tDecode - t0),
    compose: Math.round(tCompose - tDecode),
    encode: Math.round(tEncode - tCompose),
  };
  log(`  decode=${ms.decode}ms compose=${ms.compose}ms encode=${ms.encode}ms jpeg=${jpeg.length}b`);
  return { jpeg, ms };
}

/**
 * Render one frame, checking the cache first.
 * Cache hits skip the render entirely and return ms={decode:0,compose:0,encode:0}.
 * @param {import('./preview-stream.js').Session} session
 * @param {number} time
 * @param {number} [slot]
 */
export async function renderOneFrameCached(session, time, slot = 0) {
  const { cache, edl, frameVersionFn, width, height } = session;
  const fps = edl.fps || 30;
  const frameIdx = Math.round(time * fps);
  const hash = cache
    ? frameHash(session.edl._adaptationId ?? '', frameVersionFn(frameIdx), frameIdx, width, height)
    : null;

  if (cache && hash && cache.has(hash)) {
    const jpeg = await cache.read(hash);
    if (jpeg) {
      log(`cache hit frame=${frameIdx} hash=${hash}`);
      return { jpeg, ms: { decode: 0, compose: 0, encode: 0 } };
    }
  }

  const result = await renderOneFrame(session, time, slot);

  if (cache && hash) {
    cache.write(hash, result.jpeg).catch((err) => {
      log(`cache write error frame=${frameIdx}: ${err.message}`);
    });
  }

  return result;
}
