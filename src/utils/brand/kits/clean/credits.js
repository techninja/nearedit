/**
 * The built-in `clean` kit, its credits card: the deep ground of its
 * segments, a quiet heading over a short bar of the brand colour, the
 * credits in the body face. Pure data. Isomorphic.
 * @module utils/brand/kits/clean/credits
 */

import { creditsElement } from '#utils/brand/kits/creditsParts.js';
import { C, F, T } from '#utils/brand/kits/parts.js';
import { ground } from './segments.js';

export const credits = creditsElement({
  ground: [ground],
  heading: { font: F.heading, color: C.text },
  rule: { w: 10, h: 0.5, fill: C.primary, radius: 0.25 },
  row: { font: F.body, color: C.text },
  note: { font: F.body, color: C.muted },
  enter: { motion: T.enter, delay: 0.05, duration: 0.6 },
});
