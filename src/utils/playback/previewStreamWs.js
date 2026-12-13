/**
 * WebSocket setup and message handling for the client-side preview stream.
 * Extracted from previewStream.js.
 * Browser only.
 * @module utils/playback/previewStreamWs
 */

/**
 * Open the WebSocket and wire up all message handlers.
 * @param {{
 *   projectId: string, adaptationId: string, width: number, height: number,
 *   state: ReturnType<import('./previewStreamState.js').createStreamState>,
 *   onReady: () => void,
 *   onCacheProgress: (state: object) => void,
 *   setPendingMeta: (meta: {time: number, ms: object}|null) => void,
 *   getPendingMeta: () => {time: number, ms: object}|null,
 * }} opts
 * @returns {{ ws: WebSocket, lastCacheState: object, cacheCoversWindow: (from: number, count: number) => boolean }}
 */
export function openWs(opts) {
  const { projectId, adaptationId, width, height, state } = opts;
  const { s, buf } = state;

  const scheme = globalThis.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${scheme}//${globalThis.location.host}/ws`);
  ws.binaryType = 'arraybuffer';

  let lastCacheState = { filled: 0, totalFrames: 0, ranges: [] };

  ws.addEventListener('open', () => {
    ws.send(JSON.stringify({ type: 'preview_open', projectId, adaptationId, width, height }));
  });

  ws.addEventListener('message', async (event) => {
    if (typeof event.data === 'string') {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'preview_ready') {
        opts.onReady();
      } else if (msg.type === 'preview_frame') {
        opts.setPendingMeta({ time: msg.time, ms: msg.ms });
      } else if (msg.type === 'preview_rendering') {
        for (const f of msg.frames) s.renderingFrames.add(f);
        state.notifyBuffer();
      } else if (msg.type === 'preview_cache_progress') {
        const prev = lastCacheState;
        lastCacheState = {
          filled: msg.filled,
          totalFrames: msg.totalFrames,
          ranges: msg.ranges ?? [],
          filling: msg.filling ?? false,
          invalidatedRanges: msg.filling ? prev.invalidatedRanges : undefined,
        };
        opts.onCacheProgress(lastCacheState);
      } else if (msg.type === 'preview_error') {
        console.error('[preview-stream] server error:', msg.message);
      }
    } else {
      const meta = opts.getPendingMeta();
      if (!meta) return;
      opts.setPendingMeta(null);
      const bitmap = await createImageBitmap(new Blob([event.data], { type: 'image/jpeg' }));
      buf.onBitmapReady(meta.time, bitmap, meta.ms);
    }
  });

  const cacheCoversWindow = (fromFrame, count) => {
    if (!lastCacheState.ranges.length) return false;
    for (let i = fromFrame; i < fromFrame + count; i++) {
      if (!lastCacheState.ranges.some(([a, b]) => i >= a && i <= b)) return false;
    }
    return true;
  };

  return {
    ws,
    get lastCacheState() {
      return lastCacheState;
    },
    cacheCoversWindow,
  };
}
