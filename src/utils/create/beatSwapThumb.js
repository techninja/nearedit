/**
 * Beat-swap tile thumbnail document builder.
 * @module utils/create/beatSwapThumb
 */

import { createEdl } from '#utils/edl/factory.js';
import { insertGenerator } from '#utils/edl/generator.js';
import { insertTitle } from '#utils/edl/insert.js';
import { THUMB_SEED } from './thumbDoc.js';

const BEAT_COLOURS = ['#e63946', '#2a9d8f', '#e9c46a', '#457b9d'];
const BEAT_INTERVAL = 0.25;

/** @param {{ resolution?: string, fps?: number }} [like] @returns {any} */
function blank(like = {}) {
  return createEdl({
    resolution: like.resolution || '1920x1080',
    fps: like.fps > 0 ? like.fps : 30,
  });
}

/**
 * A beat-swap tile thumbnail: four solid-colour clips cycling on beat
 * boundaries, a drum icon flashing on each, and beat numbers 1–4.
 * @param {{ resolution?: string, fps?: number }} [like]
 * @returns {import('./thumbDoc.js').ThumbSpec}
 */
export function beatSwapThumb(like) {
  const duration = BEAT_COLOURS.length * BEAT_INTERVAL;
  let doc = blank(like);
  const bgTrackId = doc.tracks[0]?.trackId;
  BEAT_COLOURS.forEach((color, i) => {
    doc = insertGenerator(
      doc,
      { type: 'solid', params: { color }, seed: THUMB_SEED },
      { time: i * BEAT_INTERVAL, duration: BEAT_INTERVAL, trackId: bgTrackId },
    );
  });
  const iconParams = {
    icon: 'drum',
    filled: false,
    stroke: '#ffffff',
    strokeWidth: 2,
    size: 0.12,
    position: { x: 0.18, y: 0.78 },
  };
  doc = insertGenerator(
    doc,
    { type: 'icon', params: iconParams, seed: THUMB_SEED },
    { time: 0, duration: BEAT_INTERVAL },
  );
  const iconTrackId = doc.tracks.find((t) =>
    t.clips.some((c) => c.generator?.type === 'icon'),
  )?.trackId;
  for (let i = 1; i < BEAT_COLOURS.length; i++) {
    doc = insertGenerator(
      doc,
      { type: 'icon', params: iconParams, seed: THUMB_SEED },
      { time: i * BEAT_INTERVAL, duration: BEAT_INTERVAL, trackId: iconTrackId },
    );
  }
  const numText = (n) => ({
    content: String(n),
    fontSize: 480,
    color: '#ffffff',
    bold: true,
    align: 'center',
    animateIn: { style: 'none' },
    animateOut: { style: 'none' },
  });
  doc = insertTitle(doc, { text: numText(1), time: 0, duration: BEAT_INTERVAL });
  const numTrackId = doc.tracks.find((t) => t.clips.some((c) => c.text?.content === '1'))?.trackId;
  for (let i = 1; i < BEAT_COLOURS.length; i++) {
    doc = insertTitle(doc, {
      text: numText(i + 1),
      time: i * BEAT_INTERVAL,
      duration: BEAT_INTERVAL,
      trackId: numTrackId,
    });
  }
  return { doc, duration, still: 0 };
}
