/**
 * Behaviour of the Create tab: sections, search, tiles, the effect list,
 * and what the Web, Music and Brand sections ask for.
 * @module utils/create/panelEvents
 */

import { CREATE_DRAG_TYPE, beginDrag } from './dragTypes.js';
import { addGeneratorItem, addTextItem, applyEffectItem } from './panelActions.js';
import { TEXT_PRESETS } from './textPresets.js';
import { addElementItem } from '#utils/brandUi/addElement.js';
import { addMusicClip } from '#utils/musicUi/addClip.js';
import { addWebClip } from '#utils/webUi/addClip.js';
import { addBeatSwapClip, allGenerators, thumbOf } from './panelBeatSwap.js';

export { addBeatSwapClip, allGenerators, thumbOf };

/**
 * @typedef {Object} CreatePanelHost
 * @property {'generators'|'text'|'effects'|'web'|'music'|'brand'|'generate'} section
 * @property {string} query @property {string} hovered @property {string} status
 * @property {string[]} selection
 * @property {import('#store/TimelineState.js').TimelineStateShape} timeline
 */

/** @typedef {CreatePanelHost & HTMLElement} Host */

/** @param {Host} host @param {Event} event */
export function handleSection(host, event) {
  const { section } = /** @type {HTMLElement} */ (event.currentTarget).dataset;
  host.section = /** @type {CreatePanelHost['section']} */ (section);
  host.status = '';
}

/** @param {Host} host @param {Event} event */
export function handleSearch(host, event) {
  host.query = /** @type {HTMLInputElement} */ (event.target).value;
}

/** @param {Host} host @param {KeyboardEvent} event */
export function handleSearchKeys(host, event) {
  event.stopPropagation();
  if (event.key === 'Escape') host.query = '';
}

/** @param {HTMLElement} tile @returns {import('./dragTypes.js').CreatePayload|null} */
function payloadOf(tile) {
  const { kind, key } = tile.dataset;
  if (key === 'beat_swap') return { kind: 'beat_swap' };
  if (kind === 'text') {
    const preset = TEXT_PRESETS.find((e) => e.id === key);
    return preset ? { kind: 'text', preset: preset.id, label: preset.label } : null;
  }
  const item = allGenerators().find((e) => e.key === key);
  return item ? { kind: 'generator', ...item } : null;
}

/** @param {Host} host @param {Event} event */
export function handleAdd(host, event) {
  const payload = payloadOf(/** @type {HTMLElement} */ (event.currentTarget));
  if (!payload) return;
  if (payload.kind === 'beat_swap') {
    addBeatSwapClip().then(() => {
      host.status = 'Beat switcher added — drop clips onto it to fill the pool';
    });
    return;
  }
  host.status =
    payload.kind === 'text'
      ? addTextItem(payload.preset)
      : addGeneratorItem(/** @type {any} */ (payload));
}

/** @param {Host} host @param {Event} event */
export function handleHover(host, event) {
  host.hovered = /** @type {HTMLElement} */ (event.currentTarget).dataset.key;
}

/** @param {Host} host */
export function handleLeave(host) {
  host.hovered = '';
}

/** @param {Host} _host @param {DragEvent} event */
export function handleDragStart(_host, event) {
  const payload = payloadOf(/** @type {HTMLElement} */ (event.currentTarget));
  if (payload) beginDrag(event, CREATE_DRAG_TYPE, payload);
}

/** @param {Host} host @param {CustomEvent} event */
export function handleEffectPick(host, event) {
  event.stopPropagation();
  host.status = applyEffectItem(event.detail);
}

/** @param {Host} host @param {CustomEvent} event */
export function handleWebAdd(host, event) {
  event.stopPropagation();
  host.status = addWebClip(event.detail.address, event.detail.sizeId).message;
}

/** @param {Host} host @param {CustomEvent} event */
export function handleMusicAdd(host, event) {
  event.stopPropagation();
  const { song, label, open } = event.detail;
  host.status = addMusicClip(song, { label, open }).message;
}

/** @param {Host} host @param {CustomEvent} event */
export function handleBrandAdd(host, event) {
  event.stopPropagation();
  host.status = addElementItem(event.detail.element).message;
}

/** @param {Host} host @param {CustomEvent} event */
export function handleCaptionsStatus(host, event) {
  event.stopPropagation();
  host.status = event.detail.message;
}
