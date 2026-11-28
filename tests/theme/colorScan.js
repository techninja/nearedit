/**
 * Finds colours written directly into a stylesheet or a script — a hex
 * value, a colour function, a colour's name — which is what the interface
 * may not do (docs/app-spec/THEMES.md § For component authors): a colour
 * that is not a custom property of the theme does not follow the theme.
 * Text in, findings out; nothing here reads a file.
 * @module tests/theme/colorScan
 */

import { COLOR_NAMES } from './colorNames.js';
import { stringsOf } from './jsStrings.js';

/** @typedef {{ line: number, literal: string }} Finding */

const HEX = /(?<![\w&#-])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])/gi;
/** A colour function — but not one that only changes a colour it is given (`rgb(from var(--x) …)`). */
const FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((?!\s*from\s+var\()/gi;
/** Properties whose value may name a colour (`border: 1px solid red`). */
const PAINTS =
  /(^--|color$|^(background|border|outline|box-shadow|text-shadow|fill|stroke|filter|text-decoration|column-rule|mask))/;
const NAMES = new RegExp(`(?<![\\w-])(?:${COLOR_NAMES.join('|')})(?![\\w-(])`, 'gi');
const DECLARATION = /([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g;
/** Script: a paint property given a colour's name (`ctx.fillStyle = 'white'`). */
const NAMED_PAINT = new RegExp(
  `(?:fillStyle|strokeStyle|shadowColor|color|background|backgroundColor|borderColor|fill|stroke)` +
    `\\s*[=:]\\s*(['"\`])(${COLOR_NAMES.join('|')})\\1`,
  'gi',
);

/** @type {(text: string, from: number) => number} Line of an offset, counted from 1 */
const lineAt = (text, from) => text.slice(0, from).split('\n').length;

/**
 * Blank out what is not code, keeping every line break where it was.
 * @param {string} text
 * @param {RegExp} pattern
 * @returns {string}
 */
const blank = (text, pattern) => text.replace(pattern, (found) => found.replace(/[^\n]/g, ' '));

/**
 * @param {string} value
 * @param {boolean} named - Whether a colour's name counts here
 * @returns {string[]} The colours written in a value
 */
function literalsIn(value, named) {
  const found = [...(value.match(HEX) || []), ...(value.match(FUNCTION) || [])];
  if (named) found.push(...(value.replace(/var\(\s*--[\w-]+/g, '').match(NAMES) || []));
  return found.map((literal) => literal.replace(/\($/, '()'));
}

/**
 * Colours written in a stylesheet. Comments, strings and `url()` are not
 * read; `transparent`, `currentcolor` and the theme's own properties are
 * not colours of one's own.
 * @param {string} css
 * @returns {Finding[]}
 */
export function cssLiterals(css) {
  const code = blank(
    blank(blank(css, /\/\*[\s\S]*?\*\//g), /url\([^)]*\)/g),
    /'[^'\n]*'|"[^"\n]*"/g,
  );
  /** @type {Finding[]} */
  const findings = [];
  for (const match of code.matchAll(DECLARATION)) {
    const [, property, value] = match;
    const line = lineAt(code, match.index);
    for (const literal of literalsIn(value, PAINTS.test(property.toLowerCase()))) {
      findings.push({ line, literal });
    }
  }
  return findings;
}

/**
 * Colours written in a script: a hex value or a colour function inside a
 * string, and a colour's name given to something that paints.
 * @param {string} js
 * @returns {Finding[]}
 */
export function jsLiterals(js) {
  /** @type {Finding[]} */
  const findings = [];
  for (const { text, at } of stringsOf(js)) {
    for (const literal of literalsIn(text, false)) findings.push({ line: lineAt(js, at), literal });
  }
  for (const match of blank(js, /\/\*[\s\S]*?\*\/|\/\/[^\n]*/g).matchAll(NAMED_PAINT)) {
    findings.push({ line: lineAt(js, match.index), literal: match[2] });
  }
  return findings.sort((a, b) => a.line - b.line);
}
