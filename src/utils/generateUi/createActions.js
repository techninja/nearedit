/**
 * What Create ▸ Generate does to the open document: put a described
 * picture or clip at the edit cursor — with its stand-in card from the
 * first moment — and start generating it straight away when something
 * connected can make it. One undo step, the new clip selected, and a
 * sentence for the tab's status line. Narration is `narrate.js`.
 * @module utils/generateUi/createActions
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { attachTake, insertGenerated } from '#utils/edl/index.js';
import { parseResolution } from '#utils/edl/factory.js';
import { findClip } from '#utils/edl/query.js';
import { newClipIds } from '#utils/edl/selection.js';
import { edit, getDoc } from '#utils/editor/session.js';
import { getView, setSelection } from '#utils/editor/view.js';
import { describe, newSeed } from '#utils/generate/index.js';
import { formatTimecode } from '#utils/playback/timecode.js';
import { makerFor, presetForNew, wordsOf } from './can.js';
import { connected } from './connected.js';
import { requestCard, requestTake } from './request.js';
import { generateClips } from './runtime.js';

/** How long a new generated picture is, seconds. */
export const STILL_SECONDS = 5;

/**
 * @typedef {Object} Added
 * @property {string[]} clipIds - The new clips; empty when nothing was added
 * @property {boolean} generating - A generation was started for them
 * @property {string} message - For the status line
 */

/**
 * What to send the server for a description on the open timeline.
 * @param {Record<string, any>} generate - A description
 * @param {number} seconds
 * @returns {import('./needs.js').Need}
 */
export function needFor(generate, seconds, proxy = false) {
  const doc = getDoc();
  const { width, height } = parseResolution(doc.resolution);
  return {
    ...{ clipId: '', trackId: '', state: 'standin', card: true, generate },
    ...{ width, height, fps: doc.fps > 0 ? doc.fps : 30, seconds },
    ...(proxy && { proxy: true }),
  };
}

/**
 * Where the first of some new clips landed, in words.
 * @param {any} doc
 * @param {string} clipId
 * @returns {string} "on V2 at 00:00:05:00"
 */
export function placeText(doc, clipId) {
  const found = findClip(doc, clipId);
  const at = formatTimecode(found.clip.timelineStart, doc.fps);
  return `on ${found.track.name || 'a new track'} at ${at}`;
}

/**
 * How a sentence about new clips ends: they are being generated, or they
 * are stand-ins — and why.
 * @param {import('./can.js').Maker} maker
 * @param {boolean} known - The server has said what is connected
 * @param {number} [count]
 * @returns {string}
 */
export function nextText(maker, known, count = 1) {
  if (maker.available) return count > 1 ? 'generating them now' : 'generating it now';
  const what = count > 1 ? 'stand-ins' : 'a stand-in';
  return known ? `${what} until a generator is connected` : `${what} for now`;
}

/**
 * Upload a start image file to the server and return its absolute path.
 * @param {File} file
 * @returns {Promise<string>}
 */
export async function uploadStartImage(file) {
  const { projectId } = store.get(ProjectState);
  const res = await fetch(`/api/generate/upload-start?projectId=${encodeURIComponent(projectId)}`, {
    method: 'POST',
    headers: { 'content-type': file.type || 'image/jpeg' },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  const { path } = await res.json();
  return path;
}

/**
 * Add a described picture or clip at the edit cursor.
 * @param {{ kind: 'image'|'video', prompt: string, preset?: string, seconds?: number, startFile?: string, proxy?: boolean }} wish
 * @returns {Promise<Added>}
 */
export async function addGenerated(wish) {
  const { noun } = wordsOf(wish.kind);
  const view = getView();
  const time = view.cursorPosition || 0;
  const seconds = wish.kind === 'video' && wish.seconds > 0 ? wish.seconds : STILL_SECONDS;
  const status = await connected();
  const preset = wish.preset || presetForNew(status, wish.kind);
  const description = describe({
    ...{ kind: wish.kind, prompt: wish.prompt.trim(), preset, seed: newSeed() },
    ...(wish.startFile && { start: wish.startFile }),
  });
  const { projectId } = store.get(ProjectState);
  // The card first, so that the clip is ordinary media from the first moment.
  const card = await requestCard(projectId, needFor(description, seconds)).catch((err) => {
    console.warn('[generate] no stand-in card yet:', err?.message || err);
    return null;
  });
  const before = getDoc();
  const next = insertGenerated(before, description, {
    ...{ time, duration: seconds, autoCrossfade: view.autoCrossfade },
    ...(card && { take: card }),
  });
  const [clipId] = newClipIds(before, next);
  if (!clipId || !edit(() => next))
    return { clipIds: [], generating: false, message: `The ${noun} could not be added` };
  setSelection([clipId], { expand: false });
  const maker = makerFor(status, description);
  if (!maker.available)
    return {
      clipIds: [clipId],
      generating: false,
      message: `Added a ${noun} ${placeText(next, clipId)} — ${nextText(maker, status.known)}`,
    };
  if (wish.proxy) {
    // Fire a proxy job directly and attach its take when it lands.
    const need = { ...needFor(description, seconds, true), clipId };
    requestTake(projectId, need)
      .then((made) => {
        if (!made) return;
        edit((doc) => attachTake(doc, made, { ripple: false, autoCrossfade: false }));
      })
      .catch((err) => console.warn('[generate] proxy failed:', err?.message || err));
  } else {
    generateClips([clipId]);
  }
  return {
    clipIds: [clipId],
    generating: true,
    message: `Added a ${noun} ${placeText(next, clipId)} — ${wish.proxy ? 'generating a proxy first' : nextText(maker, status.known)}`,
  };
}
