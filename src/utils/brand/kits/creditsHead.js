/**
 * The head of the tenth standard element, `credits` — the end card that
 * lists what a timeline owes (docs/app-spec/STOCK.md § Where the credits
 * go): a heading, a handful of credits each in a slot of its own, and a
 * note. `insertCredits` fills it from the timeline; more credits than one
 * card holds go on further cards. Pure data, no imports. Isomorphic.
 * @module utils/brand/kits/creditsHead
 */

/** Credits one card holds: readable in a wide, a tall and a square frame. */
export const CREDITS_PER_CARD = 6;

/** The slots that hold one credit each, in the order they are listed. */
export const CREDIT_SLOTS = Object.freeze(
  Array.from({ length: CREDITS_PER_CARD }, (_, i) => `c${i + 1}`),
);

/** What a thumbnail of the card lists. */
const SAMPLES = [
  '“Foggy forest” by A. Person\nCC BY 4.0 — flickr.com',
  '“Harbour at dusk” by Lin Okafor\nCC BY-SA 4.0 — commons.wikimedia.org',
  '“The Earth from orbit”\nImage: NASA — images.nasa.gov',
  'Photo by Sam Rivera on Unsplash',
  '“Market street” by J. Novak\nCC0 1.0 — openverse.org',
  'Photo by Noor Haddad on Pexels',
];

export const CREDITS_HEAD = {
  label: 'Credits',
  kind: 'segment',
  duration: 6,
  minDuration: 2,
  slots: {
    title: { label: 'Heading', sample: 'Credits', max: 60 },
    ...Object.fromEntries(
      CREDIT_SLOTS.map((name, i) => [
        name,
        { label: `Credit ${i + 1}`, sample: SAMPLES[i], optional: true, max: 300, lines: 2 },
      ]),
    ),
    note: { label: 'Note', sample: 'Links in the description', optional: true, max: 200 },
  },
};
