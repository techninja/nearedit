/**
 * The built-in `documentary` kit, its credits card: the warm dark ground of
 * its segments, a small spaced heading, a hairline, the credits set quietly
 * under it, slow fades. Pure data. Isomorphic.
 * @module utils/brand/kits/documentary/credits
 */

import { creditsElement } from '#utils/brand/kits/creditsParts.js';
import { C, F, T } from '#utils/brand/kits/parts.js';
import { ground } from './segments.js';

export const credits = creditsElement({
  ground: [ground],
  heading: { font: F.body, upper: true, tracking: 0.18, size: 3.6, color: C.primary },
  rule: { w: 7, h: T.stroke, fill: C.primary },
  row: { font: F.body, color: C.text, lineHeight: 1.35 },
  note: { font: F.heading, italic: true, weight: 400, size: 2.9, color: C.muted },
  enter: { motion: T.enter, duration: 0.8 },
});
