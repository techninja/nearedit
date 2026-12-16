/**
 * Reference documents: the credits card (STOCK.md § Where the credits go).
 * `elements.js` already draws the `credits` element of every kit with only
 * its heading; here it is a card with credits on it, made the way a person
 * gets one — `insertCredits` on a timeline of credited clips — in every
 * built-in kit, and for one kit in a tall and a square frame and while it
 * arrives.
 * @module tests/compose/cases/credits
 */

import { BUILTIN_KITS, builtinKit, resolveKit } from '#utils/brand/index.js';
import { createClip, createEdl, createTrack } from '#utils/edl/factory.js';
import { creditCards, insertCredits } from '#utils/edl/index.js';

/** @typedef {import('./index.js').Case} Case */

/**
 * Two credits, not six: a card is small type all over, and the resolution
 * test — which draws every case here at 480 pixels too — measures many rows
 * of such type by where each happens to fall between two pixel rows (a
 * full card differs by a mean of 1.5 to 3.1 levels and up to 56 in a block,
 * with the very same line breaks). A full card is laid out in
 * src/utils/brand/builtin.test.js.
 */
const CREDITS = [
  {
    ...{ title: 'Foggy forest', creator: 'A. Person', license: 'cc-by-4.0' },
    url: 'https://www.flickr.com/photos/a/1',
  },
  {
    ...{ title: 'Harbour at dusk, seen from the old lighthouse', creator: 'Lin Okafor' },
    ...{ license: 'cc-by-sa-4.0', url: 'https://commons.wikimedia.org/wiki/File:Harbour.jpg' },
  },
];
const SIZES = {
  wide: { resolution: '1920x1080', size: { width: 640, height: 360 } },
  tall: { resolution: '1080x1920', size: { width: 360, height: 640 } },
  square: { resolution: '1080x1080', size: { width: 360, height: 360 } },
};

/**
 * A timeline of credited stills with its credits card at the end.
 * @param {import('#utils/brand/types.js').Kit} kit - An effective kit
 * @param {keyof typeof SIZES} format
 * @returns {{ edl: any, card: any, size: { width: number, height: number } }}
 */
export function creditsScene(kit, format) {
  const clips = CREDITS.map((credit, i) =>
    createClip({
      ...{ clipId: `p${i}`, timelineStart: i, timelineEnd: i + 1, credit },
      generator: { type: 'solid', seed: 1, params: { color: '#334155' } },
    }),
  );
  const { resolution, size } = SIZES[format];
  const edl = insertCredits(
    createEdl({
      resolution,
      tracks: [
        createTrack('video', { trackId: 'v1', clips }),
        createTrack('audio', { trackId: 'a1' }),
      ],
    }),
    kit,
    { note: 'Links in the description' },
  );
  return { edl, card: creditCards(edl)[0].clip, size };
}

/** @returns {Case[]} */
export function creditsCases() {
  /** @type {Case[]} */
  const cases = [];
  /** @type {(name: string, scene: ReturnType<typeof creditsScene>, into: number) => void} */
  const add = (name, { edl, card, size }, into) => {
    const time = card.timelineStart + (card.timelineEnd - card.timelineStart) * into;
    cases.push({ name, edl, time, text: true, footage: {}, size });
  };
  for (const { id } of BUILTIN_KITS) {
    const kit = resolveKit(builtinKit(id));
    add(`credits-${id}-wide`, creditsScene(kit, 'wide'), 0.5);
  }
  const clean = resolveKit(builtinKit('clean'));
  add('credits-clean-tall', creditsScene(clean, 'tall'), 0.5);
  add('credits-clean-square', creditsScene(clean, 'square'), 0.5);
  add('credits-clean-wide-in', creditsScene(clean, 'wide'), 0.04);
  return cases;
}
