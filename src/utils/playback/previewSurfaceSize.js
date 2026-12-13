/**
 * Canvas sizing helpers for the preview surface.
 * Extracted from previewSurface.js.
 * @module utils/playback/previewSurfaceSize
 */

import { parseResolution } from '#utils/edl/factory.js';
import { fitPreview } from '#utils/playback/previewSize.js';

/**
 * Call back when the device pixel ratio changes.
 * @param {() => void} onChange
 * @returns {() => void} Stop watching
 */
export function watchPixelRatio(onChange) {
  /** @type {MediaQueryList|null} */
  let query = null;
  const handle = () => {
    onChange();
    listen();
  };
  const listen = () => {
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', handle, { once: true });
  };
  listen();
  return () => query?.removeEventListener('change', handle);
}

/**
 * Fit a canvas to its container at the output aspect ratio.
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} box
 * @param {string} resolution - EDL resolution string
 */
export function fitCanvas(canvas, box, resolution) {
  const out = parseResolution(resolution);
  const boxHeight = box.clientHeight || (box.clientWidth * out.height) / out.width;
  const ratio = window.devicePixelRatio || 1;
  const size = fitPreview(box.clientWidth, boxHeight, out.width, out.height, ratio);
  canvas.style.width = `${size.cssWidth}px`;
  canvas.style.height = `${size.cssHeight}px`;
  if (canvas.width === size.width && canvas.height === size.height) return;
  canvas.width = size.width;
  canvas.height = size.height;
}
