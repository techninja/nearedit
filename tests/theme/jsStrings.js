/**
 * The strings of a script: the text of every `'…'`, `"…"` and template
 * literal, with where it starts. Enough of JavaScript is read to keep
 * strings apart from comments, from regular expressions and from the code
 * inside a template's `${…}`; nothing is evaluated.
 * @module tests/theme/jsStrings
 */

/** @typedef {{ text: string, at: number }} Found */

/** What may stand before a `/` that opens a regular expression. */
const BEFORE_REGEX =
  /(?:^|[(,=:[!&|?{};}+\-*%<>~^])$|\b(?:return|typeof|case|in|of|void|yield|await|delete|throw)$/;

/**
 * @param {string} js
 * @param {number} from - Index of the opening `/`
 * @returns {number} Index of the closing `/` (or of the line's end)
 */
function regexEnd(js, from) {
  let end = from + 1;
  let inClass = false;
  while (end < js.length && (inClass || js[end] !== '/') && js[end] !== '\n') {
    if (js[end] === '[') inClass = true;
    else if (js[end] === ']') inClass = false;
    end += js[end] === '\\' ? 2 : 1;
  }
  return end;
}

/**
 * @param {string} js
 * @param {number} from - Index after the opening quote
 * @param {string} quote
 * @returns {number} Index of the closing quote
 */
function quoteEnd(js, from, quote) {
  let end = from;
  while (end < js.length && js[end] !== quote) end += js[end] === '\\' ? 2 : 1;
  return end;
}

/**
 * Read a template literal: its text between the `${…}` parts is found, the
 * code inside them is read as code.
 * @param {string} js
 * @param {number} from - Index after the opening backtick
 * @param {Found[]} found
 * @returns {number} Index of the closing backtick
 */
function template(js, from, found) {
  let start = from;
  let i = from;
  while (i < js.length && js[i] !== '`') {
    if (js[i] === '\\') i += 2;
    else if (js[i] === '$' && js[i + 1] === '{') {
      found.push({ text: js.slice(start, i), at: start });
      i = code(js, i + 2, found, true) + 1;
      start = i;
    } else i += 1;
  }
  found.push({ text: js.slice(start, i), at: start });
  return i;
}

/**
 * Read code, collecting its strings.
 * @param {string} js
 * @param {number} from
 * @param {Found[]} found
 * @param {boolean} [inTemplate] - Stop at the `}` that closes a `${`
 * @returns {number} Index of that `}`, or the length of the script
 */
function code(js, from, found, inTemplate = false) {
  let depth = 0;
  for (let i = from; i < js.length; i += 1) {
    const char = js[i];
    const two = js.slice(i, i + 2);
    const line = js.indexOf('\n', i);
    const close = js.indexOf('*/', i + 2);
    if (two === '//') i = line < 0 ? js.length : line;
    else if (two === '/*') i = close < 0 ? js.length : close + 1;
    else if (char === "'" || char === '"') {
      const end = quoteEnd(js, i + 1, char);
      found.push({ text: js.slice(i + 1, end), at: i + 1 });
      i = end;
    } else if (char === '`') i = template(js, i + 1, found);
    else if (char === '/' && BEFORE_REGEX.test(js.slice(Math.max(0, i - 12), i).trimEnd())) {
      i = regexEnd(js, i);
    } else if (char === '{') depth += 1;
    else if (char === '}') {
      if (inTemplate && depth === 0) return i;
      depth -= 1;
    }
  }
  return js.length;
}

/**
 * @param {string} js
 * @returns {Found[]} Every string of the script, in order
 */
export function stringsOf(js) {
  /** @type {Found[]} */
  const found = [];
  code(js, 0, found);
  return found;
}
