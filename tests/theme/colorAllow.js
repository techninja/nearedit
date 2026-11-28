/**
 * Where a colour may be written under `src/`. Everything the interface
 * paints with comes from the theme (docs/app-spec/THEMES.md § For component
 * authors); these are the places that are not interface, each with its
 * reason. `tests/theme/colors.test.js` fails for a colour written anywhere
 * else — and for an entry here that has nothing left to allow.
 *
 * `path` is a file, or a directory when it ends in `/`. With `only`, the
 * file may hold exactly those literals, each that many times, and no other.
 * @module tests/theme/colorAllow
 */

/** @typedef {{ path: string, why: string, only?: string[] }} Allowed */

/** Not read at all. */
export const SKIPPED = Object.freeze([
  { path: 'src/vendor/', why: 'other people’s code: hybrids, the fonts' },
  { path: 'src/api/', why: 'the server: it draws pictures, never the interface' },
]);

/** The theme itself. @type {Allowed[]} */
const THEME = [
  { path: 'src/styles/themes/', why: 'the built-in themes, written by scripts/build-themes.js' },
  {
    path: 'src/utils/theme/',
    why: 'the theme model: built-in themes, defaults and rules of roles',
  },
];

/** What is painted on the picture, or is the picture. @type {Allowed[]} */
const PICTURE = [
  { path: 'src/styles/picture.css', why: 'frames and marks on a picture: the same in every theme' },
  { path: 'src/utils/compose/', why: 'the compositor: it paints the picture' },
  { path: 'src/utils/captions/', why: 'caption styles: colours of the picture' },
  {
    path: 'src/utils/brand/',
    why: 'brand kits: a brand’s own colours and the inks found for them',
  },
  { path: 'src/utils/edl/', why: 'the document: what a colour of a clip is when none is given' },
  { path: 'src/utils/director/', why: 'the director’s looks: colours it writes into a document' },
  { path: 'src/utils/create/', why: 'presets for new clips: colours of the picture' },
  { path: 'src/utils/web/', why: 'a recorded page: the colour of its cursor and highlights' },
  { path: 'src/utils/captionsUi/sample.js', why: 'the sample picture a caption style is shown on' },
  { path: 'src/utils/brandUi/elementThumb.js', why: 'the sample picture behind a brand element' },
];

/** The logo: its colours are its own, in every theme. @type {Allowed[]} */
const LOGO = [
  { path: 'src/components/atoms/app-logo/shapes.js', why: 'the logo’s six colours' },
  { path: 'src/components/atoms/app-logo/markup.js', only: ['#ffffff'], why: 'the icon’s letter' },
];

/** A value of the document shown in a field — where its picker starts. @type {Allowed[]} */
const FIELDS = [
  {
    path: 'src/components/atoms/field-color/field-color.js',
    only: ['#000000'],
    why: 'what a colour field starts from when the document has no colour',
  },
  { path: 'src/utils/inspector/fieldTemplates.js', only: ['#000000'], why: 'the same, by default' },
  { path: 'src/utils/brandUi/tokenEditorRows.js', only: ['#000000'], why: 'the same, for a kit' },
  {
    path: 'src/components/molecules/inspector-text/inspector-text.js',
    only: ['#ffffff'],
    why: 'the same, for the colour of a title',
  },
  {
    path: 'src/components/molecules/inspector-clip/inspector-clip.js',
    only: ['#3b82f6'],
    why: 'the same, for a clip’s own colour on the timeline',
  },
];

/** A colour that is written to be read, not painted with. @type {Allowed[]} */
const WORDS = [
  {
    path: 'src/utils/themeUi/importParts.js',
    only: ['#1e1e2e'],
    why: 'a line of a scheme file, as a hint in the box a theme is pasted into',
  },
];

/**
 * Not allowed, only known: interface colours written into the music
 * editor's stylesheets, which another hand owns. Each entry goes when its
 * file is fixed — the test says so.
 * @type {Allowed[]}
 */
const OWED = [
  {
    path: 'src/components/atoms/music-keys/music-keys.css',
    only: ['#cbd5e1', '#f8fafc', '#475569', '#1e293b'],
    why: 'owed: the keys of the piano are fixed slate greys',
  },
  {
    path: 'src/components/molecules/music-create/music-create.css',
    only: ['rgb()', 'rgb()'],
    why: 'owed: black scrims under the play button, with the clip label colour on them',
  },
  {
    path: 'src/components/molecules/music-piano-roll/music-piano-roll.css',
    only: ['#000', 'rgb()'],
    why: 'owed: the edge of a note mixed with black, its handle white',
  },
];

/** Every place a colour may be written, in the order a reader looks for it. */
export const ALLOWED = Object.freeze([...THEME, ...PICTURE, ...LOGO, ...FIELDS, ...WORDS, ...OWED]);
