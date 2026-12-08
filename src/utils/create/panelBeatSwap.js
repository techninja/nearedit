/**
 * Beat-swap tile helpers for the Create panel.
 * @module utils/create/panelBeatSwap
 */

import TimelineState from '#store/TimelineState.js';
import { store } from 'hybrids';
import { insertCompositionClip } from '#utils/commands/insert.js';
import { currentAdaptation } from '#utils/editor/project.js';
import { createComposition } from '#utils/projects/compositionsApi.js';
import { generatorItems } from './catalogView.js';
import { GENERATORS } from '#utils/compose/catalog.js';
import { beatSwapThumb, generatorThumb, textThumb } from './thumbDoc.js';

/** Synthetic catalog entry for the beat-swap auto-editor clip. */
export const BEAT_SWAP_ITEM = /** @type {import('./catalogView.js').CatalogItem} */ ({
  key: 'beat_swap',
  type: 'beat_swap',
  label: 'Beat switcher',
  category: 'auto_editor',
  description: 'Cycles clips from a pool on every beat boundary',
});

/** @returns {import('./catalogView.js').CatalogItem[]} */
export const allGenerators = () => [BEAT_SWAP_ITEM, ...generatorItems(GENERATORS)];

/** @param {{ time?: number, trackId?: string }} [at] */
export async function addBeatSwapClip(at = {}) {
  const ctx = currentAdaptation();
  if (!ctx) return;
  const comp = await createComposition(ctx.projectId, { name: 'Beat switcher', kind: 'beat_swap' });
  insertCompositionClip({ id: comp.id, name: comp.name, projectId: ctx.projectId }, at);
}

/** @type {Map<string, import('./thumbDoc.js').ThumbSpec>} */
const thumbs = new Map();

/** @param {'generator'|'text'} kind @param {string} key @returns {import('./thumbDoc.js').ThumbSpec} */
export function thumbOf(kind, key) {
  const { resolution, fps } = store.get(TimelineState);
  const id = `${kind}:${key}|${resolution}|${fps}`;
  if (!thumbs.has(id)) {
    const like = { resolution, fps };
    if (key === 'beat_swap') {
      thumbs.set(id, beatSwapThumb(like));
    } else {
      const item = kind === 'generator' && allGenerators().find((e) => e.key === key);
      thumbs.set(id, item ? generatorThumb(item, like) : textThumb(key, like));
    }
  }
  return thumbs.get(id);
}
