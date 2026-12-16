/**
 * Per-entity render cache. Renders one clip in isolation — transparent
 * background, its own content only — at thumbnail resolution and stores the
 * result as an AVIF file in `<project>/.cache/entities/`.
 *
 * Cache keys are content-addressed: changing a clip's source, effects or
 * generator params produces a new key; moving it on the timeline does not
 * (except for composition/beat-swap clips where timeline position affects
 * which slot is active — timelineStart is included in their hash).
 * @module api/previews/entity
 */

import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCanvasHost } from '../render/canvas/host.js';
import { renderFrame } from '../compose/renderFrame.js';
import { collectFootage, collectStills } from '../preview-stream-footage.js';
import { createSequentialDecoderPool } from '../preview-stream-decoders.js';
import { openEntityCache } from '../lib/projectCache.js';
import { hash } from '../lib/fileCache.js';
import { describeSource } from '../render/sources.js';
import { readSidecar } from '../lib/sidecar.js';
import { collectCompSources, singleClipEdl, soloTrackEdl } from './entityEdl.js';

/**
 * Content hash for a clip's entity cache entry.
 * @param {any} clip
 * @returns {string}
 */
export function entityHash(clip) {
  const isComp = !!clip.composition?.compositionId;
  const parts = [
    clip.clipId || '',
    clip.sourceFile || '',
    clip.sourceIn ?? '',
    clip.sourceOut ?? '',
    isComp ? (clip.timelineStart ?? '') : '',
    clip.updatedAt || '',
    clip.opacity ?? '',
    clip.blendMode || '',
    JSON.stringify(clip.effects || []),
    JSON.stringify(clip.generator || null),
    JSON.stringify(clip.composition || null),
    JSON.stringify(clip.text || null),
  ];
  return hash(parts.join('|'), 20);
}

/**
 * Render one clip in isolation at `time`, write AVIF to the entity cache.
 * For composition clips, `time` is absolute timeline seconds and
 * `adaptationEdl` must be supplied so beat-swap slot selection works.
 * For all other clips, `time` is clip-local seconds (0 = clip start).
 * @param {string} projectFolder
 * @param {any} clip
 * @param {any} track
 * @param {any} project
 * @param {number} time
 * @param {number} width
 * @param {number} height
 * @param {any} [adaptationEdl] - Required for composition clips
 * @returns {Promise<string>} Absolute path to the AVIF file
 */
export async function renderEntityFrame(
  projectFolder,
  clip,
  track,
  project,
  time,
  width,
  height,
  adaptationEdl,
) {
  const cacheDir = await openEntityCache(projectFolder);
  const h = entityHash(clip);
  const fileName = `${clip.clipId}_${h}_${Math.round(time * 1000)}_${width}x${height}.avif`;
  const filePath = join(cacheDir, fileName);
  if (existsSync(filePath)) return filePath;

  const fps = project.fps || 30;
  const isComp = !!clip.composition?.compositionId;
  const edl =
    isComp && adaptationEdl
      ? soloTrackEdl(clip, track, adaptationEdl)
      : singleClipEdl(clip, track, project, fps);

  const host = createCanvasHost();
  const sources = new Map();
  if (clip.sourceFile) {
    const sidecar = readSidecar(clip.sourceFile);
    if (sidecar) sources.set(clip.sourceFile, describeSource(sidecar));
  }
  if (isComp) collectCompSources(project, clip.composition.compositionId, sources);

  const decoders = createSequentialDecoderPool();
  try {
    const visible = collectFootage(edl, time, host.env, sources, { width, height }, new Map());
    await Promise.all(
      visible.map(async ({ clipId, sourceFile, size, args, sourceTime }) => {
        const frameIdx = Math.round(sourceTime * fps);
        const pixels = await decoders.read(sourceFile, frameIdx, 0, {
          args,
          width: size.width,
          height: size.height,
        });
        if (pixels) {
          const src = host.frameSource(size.width, size.height);
          host.frames.set(clipId, src.put(pixels));
        }
      }),
    );
    const stillPaths = [];
    collectStills(edl, time, host.env, stillPaths);
    if (stillPaths.length) await host.load(stillPaths);
    const canvas = renderFrame(edl, time, { width, height, env: host.env, opaque: false });
    const avif = canvas.toBuffer('image/avif');
    await writeFile(filePath, avif);
  } finally {
    decoders.closeAll();
  }

  return filePath;
}
