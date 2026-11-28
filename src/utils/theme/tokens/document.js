/**
 * Reading a Design Tokens file (format module 2025.10): its groups walked
 * into a flat list of tokens — each with its path, its type (its own, the
 * nearest group's, or that of the token it refers to) and its value with
 * every reference followed. Nothing here knows about themes. Isomorphic
 * and pure.
 * @module utils/theme/tokens/document
 */

import { isPlainObject } from '#utils/edl/jsonBag.js';
import { MAX_HOPS, at, extended, isToken, refSegments } from './refs.js';

/** Tokens read from one file, and how deep its groups may nest. */
export const MAX_TOKENS = 2000;
const MAX_DEPTH = 12;
const BAD_NAME = /^\$|[{}.]/;

/**
 * One token of a file.
 * @typedef {Object} FlatToken
 * @property {string} path - `group.name`
 * @property {string} type - '' when the file gives none
 * @property {unknown} value - References followed; undefined when one could not be
 */

/** @typedef {{ node: Record<string, any>, type: string }} Entry */
/** @typedef {(path: string, message: string) => void} Report */

/**
 * Every token of a file by its path, groups that extend others laid out.
 * @param {Record<string, any>} doc
 * @param {Report} report
 * @returns {Map<string, Entry>} `type`: the token's own, or its nearest group's
 */
function collect(doc, report) {
  /** @type {Map<string, Entry>} */
  const entries = new Map();
  /** @type {(node: Record<string, any>, path: string[], type: string) => void} */
  const walk = (node, path, type) => {
    const here = path.join('.');
    if (path.length > MAX_DEPTH || entries.size >= MAX_TOKENS)
      return report(here, 'is nested too deep');
    const group = extended(doc, node, (message) => report(here, message));
    const inherited = typeof group.$type === 'string' ? group.$type : type;
    for (const [name, child] of Object.entries(group)) {
      const childPath = [...path, name].join('.');
      if (name.startsWith('$') && name !== '$root') continue;
      if (!isPlainObject(child)) report(childPath, 'is neither a token nor a group');
      else if (name !== '$root' && BAD_NAME.test(name))
        report(childPath, 'has a name with $, {, } or . in it');
      else if (isToken(child)) {
        if (Object.keys(child).some((key) => !key.startsWith('$'))) {
          report(childPath, 'is a token and a group at once');
        }
        entries.set(childPath, {
          node: child,
          type: typeof child.$type === 'string' ? child.$type : inherited,
        });
      } else walk(child, [...path, name], inherited);
    }
  };
  walk(doc, [], '');
  return entries;
}

/**
 * Walk a Design Tokens file.
 * @param {unknown} doc - Parsed JSON
 * @returns {{ tokens: FlatToken[], problems: { path: string, message: string }[] }}
 */
export function readDocument(doc) {
  /** @type {{ path: string, message: string }[]} */
  const problems = [];
  /** @type {Report} */
  const report = (path, message) => void problems.push({ path, message });
  if (!isPlainObject(doc))
    return { tokens: [], problems: [{ path: '', message: 'must be an object' }] };
  const entries = collect(/** @type {Record<string, any>} */ (doc), report);

  /** @type {(value: unknown, from: string, hops: number) => unknown} `{ $ref }` anywhere inside a value */
  const deep = (value, from, hops) => {
    if (Array.isArray(value)) return value.map((item) => deep(item, from, hops));
    if (!isPlainObject(value)) return value;
    const object = /** @type {Record<string, any>} */ (value);
    if (typeof object.$ref === 'string') return follow(object.$ref, true, from, hops + 1).value;
    return Object.fromEntries(Object.entries(object).map(([k, v]) => [k, deep(v, from, hops)]));
  };

  /** @type {(path: string, hops: number) => { value: unknown, type: string }} */
  const resolve = (path, hops) => {
    const { node, type } = entries.get(path);
    const pointer = '$ref' in node;
    const ref = pointer ? node.$ref : node.$value;
    if (!pointer && !/^\{.*\}$/.test(String(ref)))
      return { value: deep(node.$value, path, hops), type };
    const target = follow(ref, pointer, path, hops + 1);
    return { value: target.value, type: type || target.type };
  };

  /** @type {(ref: unknown, pointer: boolean, from: string, hops: number) => { value: unknown, type: string }} */
  const follow = (ref, pointer, from, hops) => {
    const lost = { value: undefined, type: '' };
    if (hops > MAX_HOPS) return (report(from, 'refers to itself in a circle'), lost);
    const segments = refSegments(ref) || [];
    // The longest start of the path that names a token; a pointer may go on into it.
    let cut = segments.length;
    while (cut > 0 && !entries.has(segments.slice(0, cut).join('.'))) cut -= 1;
    const rest = segments.slice(cut);
    if (!cut || (!pointer && rest.length)) {
      const why = at(doc, segments) === undefined ? 'is not there' : 'is not a token';
      return (report(from, `refers to ${JSON.stringify(ref)}, which ${why}`), lost);
    }
    const token = resolve(segments.slice(0, cut).join('.'), hops);
    if (!rest.length) return token;
    const inside = rest[0] === '$value' ? at(token.value, rest.slice(1)) : undefined;
    if (inside === undefined) report(from, `refers to ${JSON.stringify(ref)}, which is not there`);
    return { value: inside, type: '' };
  };

  const tokens = [...entries.keys()].map((path) => ({ path, ...resolve(path, 0) }));
  return { tokens, problems };
}
