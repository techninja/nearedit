/**
 * Walking a ComfyUI workflow in API format as a graph: an input is a value
 * or a link `[node id, output index]` to the node it comes from. Used to
 * recognise the usual parts of a workflow somebody exported (`import.js`).
 * Isomorphic and pure.
 * @module utils/generate/importGraph
 */

/** @typedef {import('./workflow.js').Workflow} Workflow */
/** @typedef {[string, string]} Target - `[node id, input name]` */

/**
 * @param {unknown} value - The value of a node's input
 * @returns {value is [string, number]} True for a link to another node
 */
export function isLink(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    (typeof value[0] === 'string' || typeof value[0] === 'number') &&
    Number.isInteger(value[1])
  );
}

/**
 * @param {Workflow} workflow
 * @param {string} id
 * @param {string} input
 * @returns {string} The node an input comes from; '' when it is a value or missing
 */
export function sourceOf(workflow, id, input) {
  const value = workflow[id]?.inputs?.[input];
  const from = isLink(value) ? String(value[0]) : '';
  return from && Object.hasOwn(workflow, from) ? from : '';
}

/**
 * The nodes a node depends on, nearest first (itself included).
 * @param {Workflow} workflow
 * @param {string} id
 * @param {number} [limit] - Nodes visited at most
 * @returns {string[]}
 */
export function upstream(workflow, id, limit = 500) {
  const seen = new Set();
  const order = [];
  let wave = Object.hasOwn(workflow, id) ? [id] : [];
  while (wave.length && order.length < limit) {
    /** @type {string[]} */
    const next = [];
    for (const at of wave) {
      if (seen.has(at)) continue;
      seen.add(at);
      order.push(at);
      for (const name of Object.keys(workflow[at].inputs)) {
        const from = sourceOf(workflow, at, name);
        if (from && !seen.has(from)) next.push(from);
      }
    }
    wave = next;
  }
  return order;
}

/**
 * Where a number or a text really sits: the input itself when it holds a
 * value; when it is linked, the `value` (or `text`, `string`, `int`) of the
 * node it comes from — a primitive somebody wired in.
 * @param {Workflow} workflow
 * @param {string} id
 * @param {string} input
 * @param {'number'|'string'} type
 * @returns {{ target: Target, value: any } | null} null when nothing of
 *   that type is there
 */
export function valueAt(workflow, id, input, type) {
  const value = workflow[id]?.inputs?.[input];
  if (typeof value === type) return { target: [id, input], value };
  const from = sourceOf(workflow, id, input);
  if (!from) return null;
  for (const name of ['value', 'text', 'string', 'int', 'float', 'number']) {
    if (typeof workflow[from].inputs[name] === type)
      return { target: [from, name], value: workflow[from].inputs[name] };
  }
  return null;
}

/**
 * Follow one kind of link upstream until a node passes a test: from a
 * sampler's `positive` through the nodes that pass conditioning on, to the
 * text encoder.
 * @param {Workflow} workflow
 * @param {string} id - Where to start
 * @param {string[]} inputs - The input names to follow, best first
 * @param {(id: string) => boolean} found
 * @param {number} [depth]
 * @returns {string} The first node that passes; '' when the chain ends
 */
export function follow(workflow, id, inputs, found, depth = 8) {
  let at = id;
  for (let step = 0; at && step < depth; step++) {
    if (found(at)) return at;
    const next = inputs.map((name) => sourceOf(workflow, at, name)).find(Boolean);
    at = next || '';
  }
  return '';
}

/**
 * @param {Workflow} workflow
 * @returns {string[]} Node ids in the order of their numbers
 */
export function nodeIds(workflow) {
  return Object.keys(workflow).sort(
    (a, b) => Number(a) - Number(b) || a.localeCompare(b, 'en', { numeric: true }),
  );
}
