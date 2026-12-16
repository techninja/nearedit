/**
 * Seek, step and jog operations for the transport.
 * Extracted from transport.js.
 * @module utils/playback/transportSeek
 */

import { snapToFrame } from '#utils/edl/query.js';
import * as engine from '#utils/playback/transportEngine.js';
import { commit } from '#utils/playback/transportView.js';

/**
 * Move the playhead to a time, snapped to a frame.
 * @param {number} time
 * @param {number} fps
 * @param {{ moveCursor?: boolean }} [options]
 */
export function seek(time, fps, { moveCursor = true } = {}) {
  const at = Math.max(0, snapToFrame(Number(time) || 0, fps));
  if (engine.isRunning()) engine.jump(at);
  else engine.parkAudio(at);
  commit(moveCursor ? { playheadPosition: at, cursorPosition: at } : { playheadPosition: at });
}

/**
 * Step by whole frames (negative = back). Pauses playback.
 * @param {number} frames
 * @param {number} fps
 * @param {number} position
 * @param {() => void} pause
 */
export function stepFrames(frames, fps, position, pause) {
  pause();
  seek((Math.round(position * fps) + frames) / fps, fps);
}

/**
 * Jump by seconds; works during playback.
 * @param {number} seconds
 * @param {number} fps
 * @param {number} position
 */
export function jog(seconds, fps, position) {
  seek(position + seconds, fps);
}

/** Move to the start of the timeline. */
export function goToStart(fps) {
  seek(0, fps);
}

/** Move to the end of the last clip. */
export function goToEnd(fps, duration) {
  seek(duration, fps);
}
