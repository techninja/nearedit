# Brief 1 — A Credits Roll Fed by a Spreadsheet

**Agreed with the owner; not built.** First in the queue.

## Why

The owner, who once built feature-length credits by hand in another
editor: "it was such a pain, and I definitely had a couple spelling errors
that made it through the final render!" And on where the names should
live: an "online spreadsheet (google sheets public CSV …), or local
spreadsheet to manage data by the user and we just read from it".

Long scrolling credits are rare outside film; short ones (a card or two,
a quick roll) are everywhere. So: **one feature, small to use, that cannot
ship a typo unseen** — the names live in a table a person can proofread,
not in forty text clips.

## What exists to build on

- The `credits` element of every brand kit (`src/utils/brand/`, tenth
  element): a card with a heading, six lines and a note, filled from what
  the timeline owes (`insertCredits`, `credits(edl)`, `creditsText` —
  `docs/app-spec/STOCK.md` § Where the credits go). It stays; the roll is
  for people, the card for sources.
- Text layout and drawing in the shared compositor
  (`src/utils/compose/`, `docs/app-spec/COMPOSITOR.md`), kit fonts and
  tokens (`BRAND.md`).
- The guarded fetch that web clips and found pictures use for anything
  from the network (`src/api/stock/` uses it; private addresses refused).
- The derived-file pattern ([METHOD.md](../METHOD.md) § Patterns).

## Design agreed

1. **The data is a table**: rows of `section, role, name` (plus optional
   `note`, `logo`). Three ways in, in this order of work:
   - **paste** — from any spreadsheet, tab- or comma-separated;
   - **a CSV file in the project folder** — re-read when it changes;
   - **a link to a published sheet** (a Google Sheets "publish to the
     web" CSV address, or any CSV address): fetched only when the person
     presses *Fetch* or *Refresh*, through the guarded fetch, and **a copy
     is saved in the project**. The copy is what renders — never the
     network — and a refresh shows what changed before it is taken.
2. **A roll clip**: a clip that carries `roll: { source, layout, speed,
   … }` and is drawn by the compositor: the table laid out once (cached),
   then moved a **whole number of pixels per frame** — the cause of
   shimmer in scrolled text is a fractional step. Length follows from the
   table's height and the speed; asking for a length picks the nearest
   whole-pixel speed and says what it chose.
3. **Layouts**: role right-aligned beside name left-aligned (the film
   classic); centred blocks under section headings; a logos row; and
   **cards** — the same table as a few still pages instead of a scroll.
   Colours and fonts come from the brand kit.
4. **A proof sheet**, the point of it all: every name on one page (PNG,
   and a text list), in reading order, to be read by a person before the
   render; and **warnings** — two names that differ by a letter or by
   capitals (`Jon Smith` / `John Smith`), a role with no name, a name
   that appears in two sections, trailing spaces, mixed quotation marks.
   The export dialog says when the table changed since the proof was
   last opened.
5. **The timeline's own credits last**: an optional closing section
   written from `credits(edl)` — found pictures, music, and the plain
   statement of what was generated — so nothing owed is forgotten.
6. **The director**: "Apply brand" may end a piece with a roll when the
   project has a table.

## Out of scope

Editing the sheet from inside NearEdit beyond a plain grid for pasted
data; signing in to anyone's spreadsheet account; a crawl with
perspective.

## A cut that worked for other features

| Agent | Owns |
| ----- | ---- |
| `roll-core` | `src/utils/roll/**` (table parsing, checks, layout maths, key), `src/utils/edl/**` (the clip's block and operations), `src/utils/compose/**` (drawing), `tests/compose/**` |
| `roll-server` | `src/api/roll/**` (the saved copy, the fetch, the proof sheet), `bin/lib/roll*.js` (`nearedit roll proof`), render warnings |
| `roll-ui` | `src/utils/rollUi/**`, `roll-*` components: Create ▸ Brand ▸ Credits roll, the table view with warnings, the proof view, the inspector part |

Write `docs/app-spec/ROLL.md` first.

## Acceptance

- Parity: preview and render draw the same roll, frame for frame; a test
  proves the step between frames is a whole pixel at every speed offered.
- A table of 300 rows renders without the layout being recomputed per
  frame (measure it).
- A CSV with a byte-order mark, quoted commas, empty rows and non-Latin
  names comes in right; the warnings fire on a prepared table of traps.
- A published-sheet address is read through a stand-in server in tests;
  with the network unplugged the saved copy still renders.
- Pictures looked at: each layout in 16:9, 9:16 and 1:1, with two kits.
