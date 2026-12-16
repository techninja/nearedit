/**
 * Print the document the way the format check wants a JSON file: every
 * object opened up, one entry to a line — and a list on one line where it
 * holds only numbers and words and fits (a note, a bar range), or one list
 * of those; a list of several lists or of objects gets a line for each.
 * @module examples/made-from-nothing/print
 */

/** Longest line. */
const WIDTH = 100;

/** @param {any} value @returns {boolean} A number, a word, true, false or null */
const plain = (value) => value === null || typeof value !== 'object';

/**
 * @param {any} value
 * @param {string} indent - Of the line the value starts on
 * @param {number} used - Characters already on that line before the value
 * @returns {string}
 */
function print(value, indent, used) {
  if (plain(value)) return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (!value.length) return '[]';
    const parts = value.map((entry) => print(entry, inner, inner.length));
    const line = `[${parts.join(', ')}]`;
    // Several lists or objects, each of more than one entry, are a table: a row each.
    const table = value.length > 1 && value.every((entry) => !plain(entry) && size(entry) > 1);
    const fits = !line.includes('\n') && used + line.length + 1 <= WIDTH;
    return fits && !table
      ? line
      : `[\n${parts.map((part) => inner + part).join(',\n')}\n${indent}]`;
  }
  const rows = Object.entries(value).map(([key, entry]) => {
    const head = `${inner}${JSON.stringify(key)}: `;
    return head + print(entry, inner, head.length);
  });
  return rows.length ? `{\n${rows.join(',\n')}\n${indent}}` : '{}';
}

/** @param {any} value - A list or an object @returns {number} How many entries it has */
const size = (value) => (Array.isArray(value) ? value.length : Object.keys(value).length);

/**
 * A document as the text of its file.
 * @param {Record<string, any>} doc
 * @returns {string}
 */
export function printDocument(doc) {
  return `${print(doc, '', 0)}\n`;
}
