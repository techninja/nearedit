/**
 * What the server says about a theme, in plain words: the notes of a
 * Base16 import (which colours were moved so the theme reads), the
 * problems of a file (what is missing, what does not read), and why a
 * file was refused. Pure.
 * @module utils/themeUi/plainWords
 */

import { roleOf } from '#utils/theme/roles.js';

/** @typedef {import('./api.js').Problem} Problem */

/**
 * A colour a Base16 import moved.
 * @typedef {{ what: string, from: string, to: string, least: string }} Moved
 */

const HEX = '#[0-9a-f]{3,8}';
const MOVED = new RegExp(`^(.+): (${HEX}) became (${HEX}) to read at ([\\d.]+):1$`, 'i');
const CONTRAST = new RegExp(
  `^(.+): (${HEX}) reads at ([\\d.]+):1 on (.+) \\((\\w+) (${HEX})\\); ([\\d.]+):1 is wanted$`,
  'i',
);

/** @type {(text: string) => string} */
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
/** @type {(text: string) => string} */
const upperFirst = (text) => text.charAt(0).toUpperCase() + text.slice(1);
/** @type {(count: number, one: string, many: string) => string} */
const count = (n, one, many) => (n === 1 ? one : many.replace('#', String(n)));

/**
 * Read the notes of an import.
 * @param {string[]} [notes]
 * @returns {{ moved: Moved[], other: string[] }} The colours that were moved, and
 *   whatever else a note says
 */
export function readNotes(notes = []) {
  /** @type {Moved[]} */
  const moved = [];
  /** @type {string[]} */
  const other = [];
  for (const note of notes) {
    const found = MOVED.exec(note);
    if (found) moved.push({ what: found[1], from: found[2], to: found[3], least: found[4] });
    else other.push(note);
  }
  return { moved, other };
}

/**
 * @param {Moved[]} moved
 * @returns {string} "3 colours were moved to stay readable"; '' when none was
 */
export const movedSummary = (moved) =>
  moved.length
    ? count(
        moved.length,
        '1 colour was moved to stay readable',
        '# colours were moved to stay readable',
      )
    : '';

/**
 * One problem as a sentence.
 * @param {Problem} problem
 * @returns {string}
 */
export function problemSentence({ path, message }) {
  const role = path.startsWith('roles.') ? roleOf(path.slice('roles.'.length)) : null;
  if (role && message === 'is required') {
    return `${role.label} is missing — ${lowerFirst(role.description)}`;
  }
  if (path === 'scheme' && message.startsWith('is required')) {
    return 'It does not say whether it is light or dark';
  }
  if (path === 'text') return `The text ${message}`;
  if (path === 'id') return message.startsWith('"') ? upperFirst(message) : `The id ${message}`;
  if (!path || path === 'extends') return upperFirst(message);
  return `${role ? role.label : path} ${message}`;
}

/**
 * Contrast warnings, one line an ink: "Text may be hard to read on ground,
 * surface and ruler: 2.28:1 at worst, 4.5:1 is wanted".
 * @param {RegExpExecArray[]} found - Matches of the server's contrast messages
 * @returns {string[]}
 */
function contrastLines(found) {
  /** @type {Map<string, RegExpExecArray[]>} */
  const byInk = new Map();
  for (const match of found) byInk.set(match[1], [...(byInk.get(match[1]) || []), match]);
  return [...byInk].map(([what, matches]) => {
    const grounds = matches.map((match) => match[4]);
    const on =
      grounds.length > 1 ? `${grounds.slice(0, -1).join(', ')} and ${grounds.at(-1)}` : grounds[0];
    const worst = Math.min(...matches.map((match) => Number(match[3])));
    const lead = `${what} may be hard to read on ${on}`;
    return `${lead}: ${worst}:1${matches.length > 1 ? ' at worst' : ''}, ${matches[0][7]}:1 is wanted`;
  });
}

/**
 * The problems of a theme, sorted into what stops it from being kept and
 * what is worth knowing.
 * @param {Problem[]} [problems]
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function readProblems(problems = []) {
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];
  /** @type {RegExpExecArray[]} */
  const contrast = [];
  for (const problem of problems) {
    const measured = problem.level === 'warning' ? CONTRAST.exec(problem.message) : null;
    if (measured) contrast.push(measured);
    else (problem.level === 'error' ? errors : warnings).push(problemSentence(problem));
  }
  return { errors, warnings: [...contrastLines(contrast), ...warnings] };
}

/**
 * Why the server refused a file, or could not be asked.
 * @param {any} err - An `ApiError`, or whatever a failed request throws
 * @returns {{ error: string, problems: string[] }}
 */
export function refusalWords(err) {
  const listed = Array.isArray(err?.body?.problems) ? err.body.problems : [];
  if (err?.status === 422 && listed.length) {
    return { error: 'This could not be read as a theme.', problems: readProblems(listed).errors };
  }
  if (err?.status === 413)
    return { error: 'This is too large: a theme is at most 64 KB.', problems: [] };
  const detail = err?.body?.detail ? ` — ${err.body.detail}` : '';
  return { error: `${err?.message || 'The server did not answer'}${detail}`, problems: [] };
}
