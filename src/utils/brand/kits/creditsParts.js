/**
 * The layers of a `credits` card, shared by the built-in kits: a heading, a
 * rule, one line of text a credit, a note — one stack in the middle of the
 * frame that closes up around the credits that are there. A kit gives the
 * ground and how each part is set; this gives the structure, the timing
 * and the sizes that read in a wide, a tall and a square frame.
 * Pure data. Isomorphic.
 * @module utils/brand/kits/creditsParts
 */

import { CREDIT_SLOTS } from './creditsHead.js';
import { element, slot } from './parts.js';

/**
 * @typedef {Object} CreditsLook
 * @property {Record<string, any>[]} ground - The layers behind the list
 * @property {Record<string, any>} heading - Font, size, colour… of the heading
 * @property {Record<string, any>|null} rule - A shape under the heading; null for none
 * @property {Record<string, any>} row - How one credit is set
 * @property {Record<string, any>} note - How the note is set
 * @property {any} enter - How the heading arrives
 * @property {Record<string, any>} [group] - Fields of the stack to change
 */

/** Seconds between one credit arriving and the next. */
const STEP = 0.09;

/**
 * A `credits` element in a kit's look.
 * @param {CreditsLook} look
 * @returns {Record<string, any>}
 */
export function creditsElement(look) {
  const { heading, rule, row, note } = look;
  // Everything fades in and out at the language's own pace: a design a clip carries stays small.
  const exit = 'fade';
  const fade = (/** @type {number} */ delay) => ({ motion: 'fade', delay });
  const rows = CREDIT_SLOTS.map((name, i) => ({
    ...{ id: name, type: 'text', in: 'list', when: slot(name), text: slot(name) },
    ...{ size: 3.4, minSize: 2.4, lines: 4, ...(i === 0 && { gap: 3.2 }) },
    ...row,
    ...{ enter: fade(0.3 + i * STEP), exit },
  }));
  return element('credits', {
    groups: {
      list: { at: 'center', align: 'center', gap: 1.5, maxWidth: '82%', ...look.group },
    },
    layers: [
      ...look.ground,
      {
        ...{ id: 'title', type: 'text', in: 'list', when: slot('title'), text: slot('title') },
        ...{ size: 5.4, minSize: 3.4, lines: 1, ...heading, enter: look.enter, exit },
      },
      ...(rule
        ? [{ id: 'rule', type: 'shape', in: 'list', ...rule, enter: fade(0.15), exit }]
        : []),
      ...rows,
      {
        ...{ id: 'note', type: 'text', in: 'list', when: slot('note'), text: slot('note') },
        ...{ size: 2.5, minSize: 2.2, lines: 2, gap: 3.2, ...note },
        ...{ enter: fade(0.4 + CREDIT_SLOTS.length * STEP), exit },
      },
    ],
    formats: {
      tall: {
        groups: { list: { maxWidth: '100%', gap: 2.4 } },
        layers: Object.fromEntries(CREDIT_SLOTS.map((name) => [name, { size: 4.1 }])),
      },
      square: { groups: { list: { maxWidth: '100%' } } },
    },
  });
}
