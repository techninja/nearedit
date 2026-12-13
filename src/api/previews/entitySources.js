/**
 * Source collection for entity rendering of composition clips.
 * Walks a composition and its beat-swap pool slots to build the sources map
 * that the entity render path needs to decode footage.
 * @module api/previews/entitySources
 */

import { describeSource } from '../render/sources.js';
import { readSidecar } from '../lib/sidecar.js';
import { readCompositionEdl } from '../projects/compositions.js';

/**
 * Collect sources from a composition and its beat-swap pool slots.
 * @param {any} project
 * @param {string} compositionId
 * @param {Map<string, any>} sources
 */
export function collectCompSources(project, compositionId, sources) {
  const comp = (project.compositions || []).find((c) => c.id === compositionId);
  if (!comp) return;
  const ids = [comp.id];
  if (comp.kind === 'beat_swap') {
    for (const slot of comp.params?.pool || []) ids.push(slot.compositionId);
  }
  for (const id of ids) {
    try {
      const edl = readCompositionEdl(project, id);
      for (const track of edl?.tracks || []) {
        for (const clip of track.clips || []) {
          const file = clip.sourceFile;
          if (file && !sources.has(file)) {
            const sidecar = readSidecar(file);
            if (sidecar) sources.set(file, describeSource(sidecar));
          }
        }
      }
    } catch {
      /* missing composition — skip */
    }
  }
}
