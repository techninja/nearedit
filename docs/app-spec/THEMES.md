# Themes — the Editor's Colours, as Files

A theme is a small file of named colours. The editor brings five, opens in
the one that suits the system, and takes any other from a library on the
server — written by hand, or imported from one of the community's Base16
schemes. Everything a component paints with comes from the theme through
the CSS custom properties the stylesheets have always used.

```text
a theme file  <id>.tokens.json   about 35 roles, as Design Tokens (4 required)
      │ roles left out are found by rule; `extends` lays another theme under it
      ▼
every role ──► derived values (hovers, scrim, shadows, loop tint…)
      │
      ▼
custom properties on <html>:  --color-bg, --color-primary, --color-clip-video, …
  built-in themes: generated stylesheets (src/styles/themes/, one a theme)
  any other theme: set on <html> at run time, kept in the browser for the next load
```

The model is `src/utils/theme/` (isomorphic and pure, apart from `page/`);
the app's side is `src/utils/ui/theme.js`; the library is `src/api/themes/`.

## A theme

| Field | | |
| ----- | - | - |
| `id` | lower-case letters, digits, `-`, `_`; at most 40 | Its file's name, the value of `data-theme`. `system`, `light` and `dark` are preferences, never ids |
| `name`, `description` | text | For a list of themes |
| `scheme` | `light` \| `dark` | Whether the theme is light or dark: native controls, shadows and the rules below follow it. Required, unless the theme extends one |
| `extends` | another theme's id | That theme's roles lie under this one's; up to 5 themes in a chain. A chain that cannot be followed (a theme that is gone, a loop) is an error |
| `roles` | role → `#rrggbb` | Only what this theme sets |

Four roles are **required** (`bg`, `surface`, `text`, `accent`) — given by
the theme or by one it extends. Every other role has a rule that finds it
from the rest, so four colours and a scheme are a whole theme.

## Roles

What a theme's author writes. `ROLES` (`src/utils/theme/roles.js`) holds
the list as data — label, description, group, custom property, rule — so
an editor can be generated from it. Colours are opaque.

**Interface** (`interface`)

| Role | In a file | Custom property | What it colours | When left out |
| ---- | --------- | --------------- | --------------- | ------------- |
| `bg` | `interface.bg` | `--color-bg` | Ground: the page, wells and the fields one types in | **required** |
| `surface` | `interface.surface` | `--color-surface` | Surface: panels, bars, cards, dialogs and menus | **required** |
| `surface2` | `interface.surface2` | `--color-surface-2` | Quiet fill: hovered rows and buttons, chips, keycaps, the headers of audio tracks | Half way from the surface to the ground |
| `surface3` | `interface.surface3` | `--color-surface-3` | Strong fill: pressed and chosen controls, the track of a progress bar | The surface with a tenth of the text colour |
| `border` | `interface.border` | `--color-border` | Lines: borders of fields and panels, separators | The surface with a sixth of the text colour |
| `text` | `interface.text` | `--color-text` | Text: labels, values, titles | **required** |
| `muted` | `interface.muted` | `--color-text-muted` | Quiet text: field names, hints, icons at rest, the numbers of the ruler | The text a third of the way to the ground, moved until it reads on the ground, the surface and the quiet fill |
| `accent` | `interface.accent` | `--color-primary` | Accent: the main button, links, what is chosen, the play button, the loop | **required** |
| `onAccent` | `interface.onAccent` | `--color-text-inverse` | Letters on the accent and on a red or amber button | Black or white, whichever reads better on the accent |
| `focus` | `interface.focus` | `--color-focus` | The ring around what the keyboard is on | The accent, moved until it stands out from the ground and the surface (3:1) |
| `stage` | `interface.stage` | `--color-stage` | Picture surround: what lies around the preview — a tinted surround changes how a picture is judged | The ground |

**Status** (`status`)

| Role | In a file | Custom property | What it colours | When left out |
| ---- | --------- | --------------- | --------------- | ------------- |
| `danger` | `status.danger` | `--color-danger` | Errors, and the button that deletes | A red for the scheme (`#dc2626` light, `#f87171` dark) |
| `warning` | `status.warning` | `--color-warning` | What needs attention: out of date, cannot be done here | An amber (`#b45309`, `#fbbf24`) |
| `success` | `status.success` | `--color-success` | What went well; regions on the timeline | A green (`#15803d`, `#4ade80`) |
| `info` | `status.info` | `--color-info` | Notes, and a message that is neither good nor bad | A blue (`#0369a1`, `#38bdf8`) |

Each of the four is moved, when found by rule, until it reads as text on
the ground and the surface.

**Timeline** (`timeline`)

| Role | In a file | Custom property | What it colours | When left out |
| ---- | --------- | --------------- | --------------- | ------------- |
| `timeline` | `timeline.ground` | `--color-timeline-bg` | The well behind and below the tracks | The ground, a quarter towards black in a dark theme, a little towards the text in a light one |
| `ruler` | `timeline.ruler` | `--color-timeline-ruler` | The time ruler, the corner beside it, the scroll bar | The quiet fill |
| `lane` | `timeline.lane` | `--color-timeline-lane` | The ground of a track | The ground, a touch darker |
| `laneAlt` | `timeline.laneAlt` | `--color-timeline-lane-alt` | The ground of every second track | The ground, a little darker than a track |
| `grid` | `timeline.grid` | `--color-timeline-grid` | Time lines through the tracks, the lines between track headers | The strong fill in a dark theme, the lines in a light one |
| `playhead` | `timeline.playhead` | `--color-playhead` | Where playback is | The red of the logo, `#ef4444` |
| `cursor` | `timeline.cursor` | `--color-cursor` | Where the next edit lands | The text colour |
| `selection` | `timeline.selection` | `--color-selection` | The outline of chosen clips, marked words and ranges | Amber, `#f59e0b` |
| `snap` | `timeline.snap` | `--color-snap` | The line an edit snaps to; the word being said | Cyan, `#06b6d4` |
| `marker` | `timeline.marker` | `--color-marker` | Markers and their flags, keyframes | Orange, `#f97316` |

**Clips** (`clip`)

| Role | In a file | Custom property | What it colours | When left out |
| ---- | --------- | --------------- | --------------- | ------------- |
| `clipVideo` | `clip.video` | `--color-clip-video` | Video clips | `#3b82f6`, the logo's blue |
| `clipAudio` | `clip.audio` | `--color-clip-audio` | Sound: the audio of a video, a recording | `#10b981`, the logo's green |
| `clipImage` | `clip.image` | `--color-clip-image` | Still pictures | `#f59e0b`, the logo's amber |
| `clipTitle` | `clip.title` | `--color-clip-title` | Titles and other text | `#a855f7` |
| `clipGenerator` | `clip.generator` | `--color-clip-generator` | Gradients, shapes, particles | `#ec4899` |
| `clipWeb` | `clip.web` | `--color-clip-web` | Recordings of a web page | `#0891b2` |
| `clipMusic` | `clip.music` | `--color-clip-music` | Music written in the editor; the notes of its piano roll | `#818cf8` |
| `clipElement` | `clip.element` | `--color-clip-element` | Brand elements: lower thirds, intros, the logo bug | `#7fb5ad` — quiet, they cover long stretches |
| `clipPlaceholder` | `clip.placeholder` | `--color-clip-placeholder` | A clip that is still to be filled | `#8a8a8a` |
| `clipText` | `clip.text` | `--color-clip-text` | Names, waveforms and marks drawn on a clip; the letters of a marker flag | Near-black or white, whichever reads on every clip colour and on the marker |

One ink labels every clip, so a theme's clip colours are all light (dark
labels) or all deep (white labels). The colours a theme leaves out are the
bright ones, which take dark labels.

## Derived

What follows from the roles and is never written by hand (`DERIVED`,
`src/utils/theme/derived.js`).

| Custom property | What | Rule |
| --------------- | ---- | ---- |
| `--color-primary-hover`, `--color-success-hover`, `--color-warning-hover`, `--color-danger-hover`, `--color-info-hover` | A hovered fill | The colour a step away from the ground: a fifth towards white in a dark theme, 15% towards black in a light one |
| `--color-overlay` | The scrim behind a dialog | The ground darkened, at 65%, in a dark theme; the text darkened, at 45%, in a light one |
| `--shadow-sm`, `--shadow-md` | Shadows | Black at 30% / 40% in a dark theme, 5% / 7% in a light one |
| `--color-loop` | The loop region | The focus colour at 20% |
| `--color-focus-halo` | The glow around a focused field | The focus colour at 25% |
| `--color-on-warning` | Letters on a badge or mark filled with the warning colour | Black or white, whichever reads on it |
| `--color-clip-shade` | The pill under a badge on a clip | Black at 55% under light clip labels, white at 65% under dark ones |
| `--color-clip-text-inverse` | Letters on a fill of the clip label colour | Black or white, whichever reads on it |

`--color-stage` and the last four came with themes; where each is used is
under [For component authors](#for-component-authors).

## The file

A theme is stored and exchanged as a **Design Tokens** file — the format
of the W3C Design Tokens Community Group, [format module
2025.10](https://www.designtokens.org/tr/2025.10/format/) and [colour
module 2025.10](https://www.designtokens.org/tr/2025.10/color/) — named
`<id>.tokens.json` and served as `application/design-tokens+json`. One
colour token a role, in the groups `interface`, `status`, `timeline` and
`clip`; the name, the scheme and the theme it extends are NearEdit's own
data under `$extensions.nearedit`; `$description` at the top is the
description. The id is the file's name, not in the file. This is Studio,
whole — the roles it leaves out (status and clip colours among them) are
found by rule:

```json
{
  "$description": "Neutral dark grey: no colour around the picture",
  "$extensions": { "nearedit": { "name": "Studio", "scheme": "dark" } },
  "interface": {
    "$type": "color",
    "bg": { "$value": { "colorSpace": "srgb", "components": [0.0863, 0.0863, 0.0863], "hex": "#161616" } },
    "surface": { "$value": { "colorSpace": "srgb", "components": [0.1294, 0.1294, 0.1294], "hex": "#212121" } },
    "surface2": { "$value": { "colorSpace": "srgb", "components": [0.1059, 0.1059, 0.1059], "hex": "#1b1b1b" } },
    "surface3": { "$value": { "colorSpace": "srgb", "components": [0.1765, 0.1765, 0.1765], "hex": "#2d2d2d" } },
    "border": { "$value": { "colorSpace": "srgb", "components": [0.2275, 0.2275, 0.2275], "hex": "#3a3a3a" } },
    "text": { "$value": { "colorSpace": "srgb", "components": [0.9098, 0.9098, 0.9098], "hex": "#e8e8e8" } },
    "muted": { "$value": { "colorSpace": "srgb", "components": [0.6118, 0.6118, 0.6118], "hex": "#9c9c9c" } },
    "accent": { "$value": { "colorSpace": "srgb", "components": [0.2902, 0.5529, 0.9725], "hex": "#4a8df8" } },
    "onAccent": { "$value": { "colorSpace": "srgb", "components": [0.0431, 0.0431, 0.0431], "hex": "#0b0b0b" } },
    "focus": { "$value": { "colorSpace": "srgb", "components": [0.4784, 0.698, 1], "hex": "#7ab2ff" } }
  },
  "timeline": {
    "$type": "color",
    "ground": { "$value": { "colorSpace": "srgb", "components": [0.0627, 0.0627, 0.0627], "hex": "#101010" } },
    "ruler": { "$value": { "colorSpace": "srgb", "components": [0.1059, 0.1059, 0.1059], "hex": "#1b1b1b" } },
    "lane": { "$value": { "colorSpace": "srgb", "components": [0.0902, 0.0902, 0.0902], "hex": "#171717" } },
    "laneAlt": { "$value": { "colorSpace": "srgb", "components": [0.0784, 0.0784, 0.0784], "hex": "#141414" } },
    "grid": { "$value": { "colorSpace": "srgb", "components": [0.1686, 0.1686, 0.1686], "hex": "#2b2b2b" } },
    "selection": { "$value": { "colorSpace": "srgb", "components": [1, 0.8471, 0.302], "hex": "#ffd84d" } }
  },
  "clip": {
    "$type": "color",
    "text": { "$value": { "colorSpace": "srgb", "components": [0.0667, 0.0667, 0.0667], "hex": "#111111" } }
  }
}
```

**What is written** (`toDesignTokens`): sRGB components to four decimals
with the `hex` fallback, `$type` on each group, only the roles the theme
sets.

**What is read** (`fromDesignTokens`) is what the format allows:

- any of its fourteen colour spaces (`srgb`, `srgb-linear`, `hsl`, `hwb`,
  `lab`, `lch`, `oklab`, `oklch`, `display-p3`, `a98-rgb`, `prophoto-rgb`,
  `rec2020`, `xyz-d65`, `xyz-d50`), brought to sRGB with the arithmetic of
  CSS Color 4 and clipped to it; `"none"` counts as 0; the `components`
  decide, `hex` is only a fallback for other tools;
- references — `"$value": "{palette.blue}"`, `"$ref": "#/palette/blue"`,
  chains of them, and a pointer into a value
  (`#/palette/blue/$value/components/0`); a reference that leads nowhere,
  to a group, or back to itself is an error at that token;
- a token's type from its own `$type`, the nearest group's, the file's, or
  the token it refers to; a role whose type is not `color` is an error;
- groups that extend groups (`$extends`), the local group laid over the
  inherited one.

Tokens that are not roles — a palette the roles refer to, another tool's
tokens — are left as they are and named once in a warning. A colour with
`alpha` below 1 is read without it (a role is opaque), with a warning; a
colour written as text (`"#3b82f6"`, the form of drafts before 2025.10) is
read, with a warning. The resolver module of 2025.10 (sets and modifiers
across files) is not used: one file is one theme.

## Validation

`validateTheme(theme, { find, strict })` answers `{ valid, problems,
effective }`; a problem is `{ path, message, level }`, as for brand kits.

- **Errors** — nothing is stored: a bad `id`, a `scheme` that is neither
  light nor dark, a role that is not a colour, a required role nobody
  gives, a chain of `extends` that cannot be followed, a file that is not
  valid Design Tokens where a role is concerned.
- **Warnings**: a field or role a theme does not have, a name that is too
  long — and **contrast below WCAG 2 AA**, measured on these pairs
  (`CONTRAST_RULES`, `src/utils/theme/contrast.js`):

| What | Ink | On | At least |
| ---- | --- | -- | -------- |
| Text | `text` | `bg`, `surface`, `surface2`, `surface3`, `ruler` | 4.5:1 |
| Quiet text | `muted` | `bg`, `surface`, `surface2`, `ruler` | 4.5:1 |
| Links and plain buttons | `accent` | `bg`, `surface` | 4.5:1 |
| The icon of a chosen tool | `accent` | `surface3` | 3:1 |
| Letters on a filled button | `onAccent` | `accent`, `danger`, `warning` | 4.5:1 |
| The focus ring | `focus` | `bg`, `surface` | 3:1 |
| Error, warning and success text, notes | `danger`, `warning`, `success`, `info` | `bg`, `surface` | 4.5:1 |
| Clip labels | `clipText` | every clip colour, `marker` | 4.5:1 |
| The playhead | `playhead` | `lane`, `laneAlt`, `ruler` | 3:1 |
| The edit cursor | `cursor` | `lane`, `laneAlt` | 3:1 |

In a built-in theme the same pairs are **errors** (`strict`): a test
measures all five.

## Built-in themes

`src/utils/theme/builtin/`, one module a theme. Change one, then run
`node scripts/build-themes.js`.

| Id | Name | Scheme | |
| -- | ---- | ------ | - |
| `studio` | Studio | dark | Neutral dark grey — no grey carries a hue, so what surrounds the picture does not tint it. Clips in the logo's colours (blue video, green audio, amber pictures) with dark labels. **Shown when the system is dark** |
| `daylight` | Daylight | light | White panels on warm-neutral greys, a darker timeline well, deep clips with white labels; the picture surround is a grey without hue. **Shown when the system is light** |
| `midnight` | Midnight | dark | Slate navy with a blue accent: the editor's first dark look, kept |
| `paper` | Paper | light | Cool white and slate: the editor's first light look, kept |
| `contrast` | High contrast | dark | Black, white and edges that show; text at 7:1 and more, a yellow focus ring. **Shown when the system asks for more contrast** |

## Base16

A Base16 scheme — sixteen named colours, as the [Tinted
Theming](https://github.com/tinted-theming/schemes) project publishes
hundreds of — becomes a theme by rule (`parseBase16`, `fromBase16`). The
scheme file is YAML; its plain `key: value` lines are read, in the current
form (`name`, `variant`, the colours under `palette`) and the older one
(`scheme` for the name, `base00: "181818"`). A scheme given as JSON is read
too.

| Scheme colour | Becomes |
| ------------- | ------- |
| `base00`, `base01` | `bg`, `surface`; the picture surround (`stage`) is the grey as bright as `base00` |
| `base02` | `surface3`, where the text reads on it |
| `base03` | `clipPlaceholder`; half way to `base01` it is `border` |
| `base04` | `muted`, where it reads on the ground, the surface and the quiet fill |
| `base05` | `text` |
| `base08` red | `danger`, `playhead` |
| `base09` orange | `clipImage`, `marker` |
| `base0A` yellow | `warning`, `selection`; calmed with `base03`, `clipElement` |
| `base0B` green | `success`, `clipAudio` |
| `base0C` cyan | `info`, `snap`, `clipWeb` |
| `base0D` blue | `accent`, `clipVideo`; half way to `base0E`, `clipMusic` |
| `base0E` purple, `base0F` | `clipTitle`, `clipGenerator` |

The scheme is light or dark by its `variant`, or by whether `base00` is
darker than `base05`. Everything else is found by the roles' own rules.
Then the theme is made to read, with nothing tuned by hand:

- a colour that carries text or a line (`text`, `accent`, the four status
  colours, `playhead`) is moved towards black or white — its hue stays —
  until it meets the pairs of [Validation](#validation);
- the ink of clip labels is near-black or white — the one whose worst
  clip colour reads better — and each clip colour (and the marker) that it
  does not read on is moved away from it. A pastel scheme gets dark labels
  on its own pastels.

`fromBase16` answers the theme and `notes`: each colour that was moved,
from what to what.

## In the editor

Every bar — home, a project, the editor, the not-found page — has the
**theme menu**: a button with a sun while the theme showing is light and
a moon while it is dark. In the editor the command *Switch theme…*
(`theme.switch`, `Alt+Shift+T` in both keymaps, in the shortcuts list)
opens it. The interface is `src/utils/themeUi/` with `<theme-menu>` (the
button and its panel), `<theme-list>`, `<theme-import>`, `<theme-trial>`
and `<theme-swatch>`.

**The list**: *Follow the system* — saying which theme that is right now
— the built-in themes, then *Your library*. Each theme is shown by its
own colours (the `swatches` of `GET /themes`, as a miniature: ground,
a panel with letters, the accent, three clips), its name and its scheme;
the chosen one is checked, and a theme whose file has an error is
marked. The built-in themes come from the model the page has, so the
menu has them before the list arrives and when the library cannot be
read.

| What one does | What happens |
| ------------- | ------------ |
| The mouse over a theme; `↑` `↓` `Home` `End` | The whole page shows it at once (`previewTheme`). Nothing is stored |
| The mouse off the list; the focus on anything else; `Escape`; a click outside | The chosen theme is back |
| A click, `Enter` or `Space` on a theme | It is chosen: the page keeps it, the preference is stored, a library theme is kept for the next load; the menu closes |
| `Tab` | To *download* and *remove* of the row one is on, then to *Import a theme…*; stays in the menu |
| *Download* (every theme) | Its Design Tokens file, `GET /themes/:id/tokens` |
| *Remove* (library themes), or `Delete` on its row | After a confirm that names the themes built on it: `DELETE /themes/:id`. If it was the chosen theme the editor follows the system again |

One theme is tried at a time — the one the focus is on; the mouse moving
over a row takes the focus there. A finger scrolling the list tries
nothing: on a touch screen a tap chooses. When the menu closes the focus
goes back to where it was — to the page itself when the shortcut opened
it, so the next key is the editor's again.

**Import a theme…** takes a Base16 scheme (YAML or JSON) or a Design
Tokens file: dropped anywhere on the page while the menu is open, picked,
or pasted as text (pasting looks at it straight away).

1. The text goes to `POST /themes/import` without `store`. A text that is
   neither kind of file is refused in the server's words, made into
   sentences (`plainWords.js`).
2. The whole page shows the theme (`previewTheme` with the answer) while
   the panel says what it is: its colours, its kind, *n colours were
   moved to stay readable* (each from what to what), what else is worth
   knowing (contrast below AA, one line an ink), and — when the theme
   has an error — what is missing, by the role's name and what it
   colours. Nothing lies over the page in this step: it can be used.
3. **Name**: the file's own, or the file's name. The id is made from it
   as the server would (`themeIdFrom`), and the panel says the file it
   will be kept as. A name that makes no id, or the id of a built-in
   theme, cannot be kept; a library theme under that id is named, and
   replacing it is asked first (the server's `409`, then `replace`).
4. **Keep** stores it (`store: true`) and chooses it; **Cancel**,
   `Escape` or closing the menu puts the page back. Nothing is written
   before Keep.

**A chosen theme that is gone** — deleted in another window, or by hand —
is noticed once a page load (`GET /themes/:id` answers `404`) and whenever
the list is read: the preference goes back to `system` and a toast says
so.

For authors: an element whose tag starts like a table's (`<theme-…>`,
`<track-…>`) must not be followed by expressions in the same hybrids
template — the template may then be compiled in table mode, and
expressions in attributes break. `swatch.js` holds `<theme-swatch>` in a
template of its own for that reason.

## In the page

- **Built-in themes are stylesheets.** `scripts/build-themes.js` writes
  `src/styles/themes/<id>.css` — one rule, `[data-theme='<id>']`, with
  every custom property — and `src/styles/themes.css`, which imports them
  and is linked by `src/index.html`. Daylight's rule is also `:root`, so a
  page without `data-theme` is not unstyled. A test
  (`src/utils/theme/generated.test.js`) fails when a generated file is out
  of date. `src/styles/tokens.css` holds what is the same in every theme:
  spacing, type, corners, measures, layers.
- **Any other theme is set at run time**: its custom properties on
  `<html>`'s own style, read from `GET /api/themes/:id` and kept in
  `localStorage` (`nearedit_theme`: id, scheme, properties) so the next
  load can paint it at once.
- **`<html>` carries** `data-theme` (the id), `data-scheme` (`light` |
  `dark`) and the CSS `color-scheme`. Stylesheets and scripts that need to
  know light from dark ask for `[data-scheme='dark']` — never for a
  theme's id.
- **No flash.** The first thing in the page's `<head>`, before any
  stylesheet, is a classic inline script (`<script data-theme-boot>`,
  written by the build from `pickTheme` and `paintTheme` of
  `src/utils/theme/preference.js` — the functions the app itself uses). It
  reads the preference and the kept theme and puts the theme on `<html>`
  before anything is painted.
- **Canvases** that draw with theme colours read them from computed
  style, and read them again when `data-theme`, or the style of `<html>`,
  changes (`watchTheme` in `src/utils/timeline/palette.js`), or on
  `onThemeChange` of `src/utils/ui/theme.js`.

### How the page chooses

The preference is `AppState.theme` (`localStorage`, `nearedit_appState`):

| Preference | Shows |
| ---------- | ----- |
| `system` — the default, and anything that names no theme | `contrast` when the system asks for more contrast (`prefers-contrast: more`), else `studio` when it is dark, else `daylight`; follows the system as it changes |
| a built-in theme's id | That theme |
| a library theme's id | That theme: from what the browser keeps, and read again from the server once a page load. Until it is first read — or when it is gone — the system's theme stands in |
| `light`, `dark` (stored by older versions) | `daylight`, `studio` |

The `theme-toggle` in the bars flips between the system's two themes:
it stores the one of the other scheme, and `system` again when that is
what the system would show anyway.

### For a picker

```js
import { setAppState } from '#store/AppState.js';
import { keepTheme } from '#utils/theme/page/kept.js';
import { forgetTheme, onThemeChange, previewTheme, resolveTheme } from '#utils/ui/theme.js';
```

- **List**: `GET /api/themes`. **Choose**: `setAppState({ theme: id })`
  (or `'system'`). For a library theme, call `keepTheme(answer)` first
  with the answer of `GET /api/themes/:id` (`{ id, scheme, variables }` is
  what it needs) — the theme then paints without waiting for the server.
- **Try without choosing**: `previewTheme(answer)`, and
  `previewTheme(null)` to go back. Works with the answer of
  `POST /api/themes/import`, so a file can be looked at before it is kept.
- **After saving a theme that is showing**: `keepTheme(answer)` with the
  `PUT`'s answer, then `setAppState({ theme: id })`. **After deleting or
  changing one elsewhere**: `forgetTheme(id)`.
- `resolveTheme(preference)` says what a preference shows
  (`{ id, scheme, variables }`); `onThemeChange(listener)` calls back
  whenever the page's theme changes.

## The library

```text
<data>/themes/                        NEAREDIT_THEMES_DIR moves it
  catppuccin-mocha.tokens.json        one Design Tokens file a theme; the id is the file's name
```

A file put there by hand is listed like one stored through the API. A
file that is broken, or larger than 64 KB, is still listed — with its
problems, and with the roles it does give. A file whose name is not an id,
or that is a symbolic link, is not a theme. The library holds at most 500
themes. A built-in theme's id, `system`, `light` and `dark` cannot be the
id of a library theme.

### Routes

All under `/api`. Errors are `{ error, detail? }`; a theme that does not
validate is `422` with `problems`.

| Route | |
| ----- | - |
| `GET /themes` | `{ themes }`: the built-in themes, then the library's by name. Each `{ id, name, description, scheme, source: 'builtin' \| 'library', extends, swatches: { bg, surface, text, accent, clipVideo, clipAudio, clipImage }, problems, errors }` — the last two are counts |
| `GET /themes/:id` | One theme: `{ id, source, name, description, scheme, extends, theme, tokens, roles, variables, chain, problems }`. `theme` is the plain form (only the roles it sets), `tokens` its Design Tokens document, `roles` every role resolved, `variables` every custom property, `chain` the ids it rests on. `404` when there is none |
| `GET /themes/:id/tokens` | The Design Tokens file itself, as a download |
| `PUT /themes/:id` | Create or replace a library theme. Body `{ theme }` — the plain form, `{ name, description, scheme, extends, roles }` — or `{ tokens }`, a Design Tokens document, which is stored as it came (other tools' tokens and `$extensions` stay). Answers as `GET`, with warnings in `problems`. `403` for a built-in theme, `409` when the library is full or the file's place is a link, `413` over 64 KB, `422` for a bad id or a theme with an error — nothing is written |
| `DELETE /themes/:id` | `204`. `403` for a built-in theme, `404` when there is none. Themes that extend it are listed with an error from then on |
| `POST /themes/import` | Body `{ text, id?, name?, store?, replace? }`: the text of a Base16 scheme or of a Design Tokens file. Answers the theme it would be — as `GET`, plus `format` (`base16` \| `tokens`), `notes` (what a Base16 import moved) and `stored` — with `id` made from the name unless given. With `store: true` it is kept (`201`); `409` when that id is in the library and `replace` is not set. `422` when the text is neither kind of file, when no id can be made, or — only when storing — when the theme has an error |

A theme file is written whole or not at all (beside its place, then
renamed), and never through a link.

## Adding a theme by hand

1. Write `<data>/themes/my-theme.tokens.json`. The least a theme needs:

   ```json
   {
     "$extensions": { "nearedit": { "name": "My theme", "scheme": "dark" } },
     "interface": {
       "$type": "color",
       "bg": { "$value": { "colorSpace": "srgb", "components": [0.06, 0.08, 0.1] } },
       "surface": { "$value": { "colorSpace": "oklch", "components": [0.24, 0.02, 250] } },
       "text": { "$value": { "colorSpace": "srgb", "components": [0.9, 0.93, 0.95] } },
       "accent": { "$value": { "colorSpace": "hsl", "components": [28, 100, 62] } }
     }
   }
   ```

   Or start from another: `"extends": "studio"` beside `"scheme"`, and
   only the roles that differ.
2. `GET /api/themes/my-theme` says what it resolves to and what does not
   read (`problems`).
3. Choose it: until there is a picker, in the browser's console —
   `(await import('/store/AppState.js')).setAppState({ theme: 'my-theme' })`.

A Base16 scheme needs no file of its own making:
`curl -X POST localhost:3000/api/themes/import -H 'content-type: application/json' -d "$(jq -Rs '{text: ., store: true}' gruvbox-dark-medium.yaml)"`.

## For component authors

- Paint with the custom properties above. A colour written into a
  stylesheet or a drawing routine does not follow the theme, and
  `tests/theme/colors.test.js` fails for one.
- Ask for the scheme (`[data-scheme='dark']`), not for a theme.
- Each ink has its grounds: `--color-clip-text` on a clip colour and on
  `--color-clip-shade` (the pill of a badge on a clip),
  `--color-clip-text-inverse` on a fill of the label colour,
  `--color-on-warning` on the warning colour, `--color-text` on a tint of
  any hue. The preview's surround is `--color-stage`; the glow of a
  focused field is `--color-focus-halo`.
- What lies on a picture is not the theme's: `src/styles/picture.css`.
- All of it — what a component may do with colour and what it may not —
  is in [CONTRIBUTING.md](../../CONTRIBUTING.md#colour).
