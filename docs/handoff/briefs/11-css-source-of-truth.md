# Brief 11 — CSS as the single source of truth for themes

## The problem

Built-in themes are defined twice: once as CSS custom properties in
`src/styles/themes/*.css` (what the browser uses) and once as JS objects
in `src/utils/theme/builtin/*.js` (what the server-side contrast validator
and theme list route use). Every colour change must be made in both places.
This is how `clipComposition` was missing from the JS objects when it was
added to the CSS, causing CI failures.

The JS objects exist because the server needs colour values without a DOM.
That is a solvable problem — parse the CSS once at startup — not a reason
to maintain a parallel representation.

This also contradicts the "no build step" principle: the CSS files are the
natural home for design tokens in a no-build project.

## What the spec document should decide

- How the server reads CSS custom properties at startup (one parse per
  theme file, cached; `src/api/themes/builtin.js` or similar)
- Whether the CSS parser is a small inline implementation or a dependency
  (inline is fine — only `:root { --token: value; }` needs to be read)
- What happens to `src/utils/theme/builtin/*.js` — deleted, or kept as
  thin metadata-only objects (id, name, description, scheme, extends) with
  no colour data
- How the contrast validator and `effectiveTheme` receive colours — same
  interface, different source
- Migration path: new CSS parser lands, JS colour data removed, tests
  updated to assert against CSS values only

## What is already there

- `src/styles/themes/` — five CSS files, each a `:root {}` block of
  `--color-*` custom properties; these are correct and complete
- `src/utils/theme/builtin/*.js` — JS objects with a `roles` map; these
  are the ones to eliminate
- `src/utils/theme/rolesTimeline.js` — hardcoded default colours per clip
  kind; these should become the CSS fallback values (already are in the
  CSS, just need the server to read them the same way)
- `src/api/themes/library.js` — `openBuiltin` is where the server loads a
  built-in theme; this is the entry point for the migration

## Scope

Server-side only. The browser already reads CSS variables natively.
No changes to the theme import/export format, the contrast rules, or the
theme API shape. Tests that assert on role values will need updating to
match CSS values rather than JS object values.
