/**
 * Dragging a found picture to the timeline. The drag travels as the media
 * bin's own type, so the timeline lights up the track and the time it
 * would land at — but what it carries is not a file yet, so the timeline's
 * own drop places nothing. This module hears the drop first, reads where
 * the timeline showed it would go, and picks the picture for that place
 * (`pickItem`): copied into the project, then put there with a slow move.
 * @module utils/stockUi/drag
 */

import { getDoc } from '#utils/editor/session.js';
import { MEDIA_DRAG_TYPE } from '#utils/media/library.js';
import { timelineStage } from '#utils/timeline/stageHost.js';
import { pickItem } from './pick.js';

/** @typedef {import('#utils/stock/item.js').FoundItem} FoundItem */

/** What marks the payload as a found picture: no file, nothing `insertMedia` places. */
export const STOCK_ITEM_TYPE = 'stock';

/** @type {{ item: FoundItem, stop: () => void }|null} The drag under way */
let dragging = null;

/**
 * Where on the timeline a drop lands, as the timeline itself showed it.
 * @param {EventTarget|null} target - What the drop fell on
 * @returns {{ time?: number, trackId?: string }|null} null when it was not
 *   dropped on the timeline; `trackId` only for an unlocked video track
 */
export function dropPlace(target) {
  const host = target instanceof Element ? target.closest('timeline-stage') : null;
  if (!host) return null;
  const shown = timelineStage(host)?.overlay?.drop;
  if (!shown || !Number.isFinite(shown.time)) return {};
  const track = getDoc().tracks.find((candidate) => candidate.trackId === shown.trackId);
  const trackId = track?.type === 'video' && !track.locked ? track.trackId : undefined;
  return { time: Math.max(0, shown.time), trackId };
}

/** @param {DragEvent} event - A drop anywhere in the window, heard before its target hears it */
function handleDrop(event) {
  const place = dragging && dropPlace(event.target);
  if (place) void pickItem(dragging.item, place);
}

/** The drag ended, dropped or not. */
export function endStockDrag() {
  dragging?.stop();
  dragging = null;
}

/**
 * A result starts being dragged.
 * @param {DragEvent} event - The `dragstart`
 * @param {FoundItem} item
 */
export function beginStockDrag(event, item) {
  if (!event.dataTransfer) return;
  endStockDrag();
  const { provider, id, title } = item;
  const payload = { type: STOCK_ITEM_TYPE, provider, id, filename: title || id };
  event.dataTransfer.setData(MEDIA_DRAG_TYPE, JSON.stringify(payload));
  event.dataTransfer.setData('text/plain', item.pageUrl || title || id);
  event.dataTransfer.effectAllowed = 'copy';
  globalThis.addEventListener('drop', handleDrop, true);
  dragging = { item, stop: () => globalThis.removeEventListener('drop', handleDrop, true) };
}
