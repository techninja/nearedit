/**
 * The built-in `bold` kit, its credits card: black, the heading in tall
 * capitals over a block of the brand colour, the credits in a heavy sans.
 * Pure data. Isomorphic.
 * @module utils/brand/kits/bold/credits
 */

import { creditsElement } from '#utils/brand/kits/creditsParts.js';
import { C, F } from '#utils/brand/kits/parts.js';
import { ground } from './segments.js';

export const credits = creditsElement({
  ground: [ground],
  heading: { font: F.heading, size: 7.5, minSize: 4.5, color: C.primary, lineHeight: 0.98 },
  rule: { w: 18, h: 1.2, fill: C.primary },
  row: { font: F.body, weight: 600, color: C.text },
  note: { font: F.body, upper: true, tracking: 0.08, color: C.muted },
  enter: { motion: 'slide-up', duration: 0.4, by: 'block' },
});
