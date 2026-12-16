/**
 * The built-in `playful` kit, its credits card: paper and drifting dots,
 * the heading in handwriting, the credits in a round heavy sans, the note
 * on a pill of the brand colour. Pure data. Isomorphic.
 * @module utils/brand/kits/playful/credits
 */

import { creditsElement } from '#utils/brand/kits/creditsParts.js';
import { C, F, T } from '#utils/brand/kits/parts.js';
import { ground } from './segments.js';

export const credits = creditsElement({
  ground,
  heading: { font: F.heading, size: 6.2, minSize: 3.6, color: C.primary, lineHeight: 1 },
  rule: null,
  row: { font: F.body, weight: 600, color: C.text },
  note: {
    ...{ font: F.body, color: C.onPrimary },
    plate: { color: C.primary, pad: 0.55, radius: 6 },
  },
  enter: { motion: T.enter, delay: 0.05, duration: 0.7, ease: 'back-out' },
});
