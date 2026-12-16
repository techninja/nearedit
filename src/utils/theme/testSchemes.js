/**
 * Base16 scheme files for the tests, as the Tinted Theming project
 * publishes them (github.com/tinted-theming/schemes, MIT): two dark
 * schemes — one pastel — and a light one, and a file in the older form.
 * Not a test file itself.
 * @module utils/theme/testSchemes
 */

/** @type {(head: string, colors: string[], indent?: string) => string} */
const file = (head, colors, indent = '  ') =>
  `${head}\n${colors.map((c, i) => `${indent}base0${i.toString(16).toUpperCase()}: "${c}"`).join('\n')}\n`;

const head = (
  /** @type {string} */ name,
  /** @type {string} */ author,
  /** @type {string} */ variant,
) => `system: "base16"\nname: "${name}"\nauthor: "${author}"\nvariant: "${variant}"\npalette:`;

/** Pastel accents on a dark ground: clip labels must come out dark. */
export const CATPPUCCIN_MOCHA = file(
  head('Catppuccin Mocha', 'https://github.com/catppuccin/catppuccin', 'dark'),
  [
    ...['#1e1e2e', '#181825', '#313244', '#45475a', '#585b70', '#cdd6f4', '#f5e0dc', '#b4befe'],
    ...['#f38ba8', '#fab387', '#f9e2af', '#a6e3a1', '#94e2d5', '#89b4fa', '#cba6f7', '#f2cdcd'],
  ],
).replace('"#1e1e2e"', '"#1e1e2e" # base');

export const GRUVBOX_DARK_MEDIUM = file(
  head('Gruvbox dark, medium', 'Dawid Kurek, morhetz (https://github.com/morhetz/gruvbox)', 'dark'),
  [
    ...['#282828', '#3c3836', '#504945', '#665c54', '#bdae93', '#d5c4a1', '#ebdbb2', '#fbf1c7'],
    ...['#fb4934', '#fe8019', '#fabd2f', '#b8bb26', '#8ec07c', '#83a598', '#d3869b', '#d65d0e'],
  ],
);

export const SOLARIZED_LIGHT = file(
  head('Solarized Light', 'Ethan Schoonover (modified by aramisgithub)', 'light'),
  [
    ...['#fdf6e3', '#eee8d5', '#93a1a1', '#839496', '#657b83', '#586e75', '#073642', '#002b36'],
    ...['#dc322f', '#cb4b16', '#b58900', '#859900', '#2aa198', '#268bd2', '#6c71c4', '#d33682'],
  ],
);

/** The older form: `scheme` for the name, colours without `#` and without `palette`. */
export const OLD_FORM = file(
  'scheme: "Default Dark"\nauthor: "Chris Kempson (http://chriskempson.com)"',
  [
    ...['181818', '282828', '383838', '585858', 'b8b8b8', 'd8d8d8', 'e8e8e8', 'f8f8f8'],
    ...['ab4642', 'dc9656', 'f7ca88', 'a1b56c', '86c1b9', '7cafc2', 'ba8baf', 'a16946'],
  ],
  '',
);

/** The three schemes the importer is shown working on. */
export const SCHEMES = Object.freeze({
  'catppuccin-mocha': CATPPUCCIN_MOCHA,
  'gruvbox-dark-medium': GRUVBOX_DARK_MEDIUM,
  'solarized-light': SOLARIZED_LIGHT,
});
