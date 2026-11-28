/**
 * The one action from a found picture to the timeline: the picture is
 * copied into the project (`POST /stock/fetch` — it can take as long as a
 * download), then put at the edit cursor on a track above the picture with
 * a slow move over it, selected, as one undo step. Pictures picked in a
 * row follow one another. A provider that asks to slow down is a message
 * with a time, not a failure. Contract: docs/app-spec/STOCK.md § In the editor.
 * @module utils/stockUi/pick
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { api } from '#utils/api/http.js';
import { edit, getDoc } from '#utils/editor/session.js';
import { getView, setSelection, setView } from '#utils/editor/view.js';
import { findClip } from '#utils/edl/query.js';
import { loadLibrary } from '#utils/media/library.js';
import { formatTimecode } from '#utils/playback/timecode.js';
import { isPlaying, seek } from '#utils/playback/transport.js';
import { countDownTo, finderState } from './finder.js';
import { itemKey } from './finderModel.js';
import { STILL_SECONDS, placePicture } from './place.js';

/** @typedef {import('./finderModel.js').PickState} PickState */
/** @typedef {{ time?: number, trackId?: string }} Where - A drop on the timeline */

/** Pictures being copied, and where the next one picked meanwhile will start. */
const queue = { running: 0, next: 0 };

/**
 * Note where the copying of a picture stands.
 * @param {string} key
 * @param {PickState} pick
 */
function note(key, pick) {
  finderState.set((state) => ({ picks: { ...state.picks, [key]: pick } }));
}

/**
 * Where a picture picked now starts: at the cursor — or, while others are
 * still being copied, after the one before it.
 * @param {Where} at
 * @returns {number} Seconds
 */
function startTime(at) {
  if (Number.isFinite(at.time)) return Math.max(0, at.time);
  const cursor = getView().cursorPosition || 0;
  const time = queue.running ? queue.next : cursor;
  queue.next = time + STILL_SECONDS;
  return time;
}

/**
 * Put a picture that is in the project on the timeline: one undo step,
 * the new clip selected, the cursor at its end so the next one follows.
 * @param {any} media - A media item with its `source`
 * @param {Where & { follow?: boolean }} [at] - `follow`: move the cursor to the clip's end
 * @returns {string} A sentence for a status line; '' when it could not be placed
 */
export function placeOnTimeline(media, at = {}) {
  const view = getView();
  const time = Number.isFinite(at.time) ? at.time : view.cursorPosition || 0;
  const options = { time, trackId: at.trackId, autoCrossfade: view.autoCrossfade };
  const placed = placePicture(getDoc(), media, options);
  if (!placed.clipId) return '';
  edit(() => placed.edl);
  setSelection([placed.clipId], { expand: false });
  setView({ activeTrackId: placed.trackId });
  if (at.follow && !isPlaying()) seek(placed.end);
  const { track } = findClip(placed.edl, placed.clipId);
  return `On ${track.name || 'the timeline'} at ${formatTimecode(placed.start, placed.edl.fps)}`;
}

/**
 * What a failed fetch is, as the panel shows it.
 * @param {any} err - An `ApiError`
 * @returns {PickState}
 */
export function pickFailure(err) {
  if (err.status === 429) {
    const wait = Number(err.body?.retryAfter) || 0;
    const retryAt = wait > 0 ? Date.now() + wait * 1000 : 0;
    return { status: 'limited', message: err.message, retryAt };
  }
  const message = [err.message, err.body?.detail].filter(Boolean).join(' — ');
  return { status: 'failed', message: message || 'The picture could not be copied' };
}

/**
 * Pick a found picture: copy it into the project and put it on the timeline.
 * @param {import('#utils/stock/item.js').FoundItem} item
 * @param {Where} [at] - Where it was dropped; default: the cursor, above the picture
 * @returns {Promise<boolean>} true when it is on the timeline
 */
export async function pickItem(item, at = {}) {
  const key = itemKey(item);
  if (finderState.get().picks[key]?.status === 'fetching') return false;
  const { projectId, adaptationId } = store.get(ProjectState);
  const time = startTime(at);
  queue.running++;
  note(key, { status: 'fetching', message: 'Copying the picture into the project…' });
  try {
    const body = { projectId, provider: item.provider, id: item.id };
    const answer = await api('/stock/fetch', { body });
    loadLibrary().catch((err) => console.warn('[stock] the media list was not reloaded:', err));
    // The answer of a project that was left meanwhile is a file there, not a clip here.
    const here = store.get(ProjectState).adaptationId === adaptationId;
    const follow = !Number.isFinite(at.time);
    const where = here ? placeOnTimeline(answer.media, { time, trackId: at.trackId, follow }) : '';
    const said = [
      where || 'Copied into the project — no track could take it',
      ...(answer.warnings || []),
    ];
    note(key, { status: where ? 'done' : 'failed', message: `${said.join('. ')}.` });
    return Boolean(where);
  } catch (err) {
    const pick = pickFailure(err);
    note(key, pick);
    if (pick.retryAt) countDownTo(pick.retryAt);
    return false;
  } finally {
    queue.running--;
  }
}
