/**
 * Transport — the single owner of the playback clock. The keyboard handler,
 * the timeline and the transport buttons all call these functions; nothing
 * else starts, stops or moves playback.
 *
 * Positions live in ViewState: `playheadPosition` is what the preview
 * shows, `cursorPosition` is the edit cursor. While stopped they move
 * together; while playing only the playhead runs. Stopping either returns
 * the playhead to the cursor (`stop`, Space) or brings the cursor to the
 * playhead (`pause`, Enter). The document is read from the edit session and
 * never written.
 * @module utils/playback/transport
 */

import { store } from 'hybrids';
import ViewState from '#store/ViewState.js';
import { timelineDuration } from '#utils/edl/query.js';
import { getDoc } from '#utils/editor/session.js';
import { loopRange, playStart } from '#utils/playback/looping.js';
import { frameAt } from '#utils/playback/timecode.js';
import * as engine from '#utils/playback/transportEngine.js';
import { commit, viewNow } from '#utils/playback/transportView.js';
import {
  seek as _seek,
  stepFrames as _stepFrames,
  jog as _jog,
  goToStart as _goToStart,
  goToEnd as _goToEnd,
} from '#utils/playback/transportSeek.js';

export { onFrame } from '#utils/playback/transportEngine.js';
export { waitForAudio } from '#utils/playback/transportEngine.js';
export { setLoop, setLoopRange } from '#utils/playback/transportLoop.js';

/** @type {((from: number, fps: number) => Promise<void>) | null} */
let playGate = null;
/** True from the moment play() is called until the engine starts or play is cancelled. */
let playIntent = false;

/**
 * Register a function called before the engine starts on Play.
 * It receives the start time and fps; resolves when ready to roll.
 * Only one gate at a time; call with null to clear.
 * @param {((from: number, fps: number) => Promise<void>) | null} fn
 */
export function registerPlayGate(fn) {
  playGate = fn;
}

/** @returns {number} Frame rate of the document */
const fps = () => getDoc().fps || 30;

/** @returns {number} Timeline duration, seconds */
export const getDuration = () => timelineDuration(getDoc().tracks);

/** @returns {boolean} */
export const isPlaying = () => playIntent || engine.isRunning();

/** @returns {number} Current playhead position, seconds */
export function getPosition() {
  return engine.isRunning() ? engine.playPosition() : viewNow().playheadPosition;
}

/**
 * Start playback at the playhead. If it sits at the end, start over from
 * the edit cursor (or the top). The cursor is left at the starting point.
 * Call from a user gesture, so the browser lets audio start.
 * @returns {boolean} False when there is nothing to play
 */
export async function play() {
  if (playIntent || engine.isRunning()) return true;
  const duration = getDuration();
  const loop = loopRange(store.get(ViewState), duration);
  if (duration <= 0 && !loop) return false;
  const { playheadPosition, cursorPosition } = viewNow();
  const from = playStart(playheadPosition, duration, loop, cursorPosition);
  playIntent = true;
  commit({ playing: true, playheadPosition: from, cursorPosition: from });
  if (playGate) {
    console.log(`[transport] play gate start from=${from.toFixed(3)}`);
    await playGate(from, fps());
    console.log('[transport] play gate done');
  }
  // Check before clearing intent — stop()/pause() may have fired during the gate.
  // playIntent is cleared synchronously by stop(); the store write is async so
  // store.get(ViewState).playing may not have landed yet.
  if (!playIntent) {
    console.log('[transport] play cancelled during gate (stop was called)');
    return true;
  }
  engine.run(from);
  playIntent = false;
  return true;
}

/**
 * Stop where playback is; the edit cursor follows the playhead (Enter).
 * The playhead lands on the frame that was showing.
 */
export function pause() {
  if (!playIntent && !engine.isRunning()) return;
  playIntent = false;
  engine.halt();
  const at = frameAt(engine.playPosition(), fps()) / fps();
  commit({ playing: false, playheadPosition: at, cursorPosition: at });
  engine.parkAudio(at);
}

/** Stop and return the playhead to the edit cursor (Space, K, Stop button). */
export function stop() {
  playIntent = false;
  if (engine.isRunning()) engine.halt();
  const at = viewNow().cursorPosition;
  commit({ playing: false, playheadPosition: at });
  engine.parkAudio(at);
}

/** Play/stop toggle. returnToCursor=true (Space) returns to cursor; false (Enter) leaves playhead and moves cursor there. */
export function toggle({ returnToCursor = true } = {}) {
  if (!isPlaying()) return play();
  if (returnToCursor) stop();
  else pause();
  return false;
}

export function seek(time, options) {
  return _seek(time, fps(), options);
}
export function stepFrames(frames) {
  return _stepFrames(frames, fps(), getPosition(), pause);
}
export function jog(seconds) {
  return _jog(seconds, fps(), getPosition());
}
export function goToStart() {
  return _goToStart(fps());
}
export function goToEnd() {
  return _goToEnd(fps(), getDuration());
}

/** Stop playback and release every audio element and node (leaving the editor). */
export function shutdown() {
  pause();
  engine.releaseAudio();
}
