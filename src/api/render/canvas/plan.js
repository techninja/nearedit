/**
 * The plan of one canvas segment: the document as the compositor will see
 * it, the footage to decode, the stills to load, and the encoder to pipe
 * frames into. No I/O happens here. Pure.
 * Reference: docs/app-spec/RENDER.md § The canvas path.
 * @module api/render/canvas/plan
 */

import { createContext } from '../context.js';
import { encodeArgs } from './encodeArgs.js';
import { segmentMedia } from './planMedia.js';

/**
 * @typedef {Object} Footage
 * @property {string} clipId
 * @property {string} file
 * @property {number} first @property {number} count
 * @property {number} width @property {number} height
 * @property {string[]} args
 * @typedef {Object} Still
 * @property {string} file
 * @property {number} width @property {number} height
 * @property {string[]} args
 * @typedef {Object} CanvasPlan
 * @property {any} doc
 * @property {number} width @property {number} height @property {number} fps
 * @property {number} startFrame @property {number} frames
 * @property {Footage[]} footage
 * @property {string[]} images
 * @property {Still[]} stills
 * @property {string[]} encoderArgs
 * @property {string} output
 */

/**
 * Build the plan of a canvas segment.
 * @param {{ fps?: number, resolution?: string, tracks?: any[] }} edl
 * @param {import('../context.js').PlanOptions & { size?: { width: number, height: number } }} [options]
 * @returns {CanvasPlan}
 */
export function buildCanvasPlan(edl, options = {}) {
  const ctx = createContext(edl, options);
  const { timing } = ctx;
  const out = options.size || ctx.out;
  const output = options.outputPath || 'segment.mp4';
  return {
    doc: { ...edl, tracks: ctx.tracks },
    width: out.width,
    height: out.height,
    fps: timing.fps,
    startFrame: timing.startFrame,
    frames: timing.frames,
    ...segmentMedia(ctx.tracks, ctx, out, (file) => Boolean(options.probes?.[file]), options.env),
    encoderArgs: encodeArgs({ ...out, timing, preset: ctx.preset, output }, options.lossless),
    output,
  };
}
