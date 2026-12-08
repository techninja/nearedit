/**
 * What a generated clip still needs, seen from the interface: the entry
 * `generateNeeds` gives for it, and a key that is the same for every clip
 * asking for the same thing — the same description never runs twice, so
 * clips that share one share a request. Pure and isomorphic.
 * @module utils/generateUi/needs
 */

import { generateNeeds } from '#utils/edl/index.js';

/** @typedef {import('#utils/edl/generatedQuery.js').GenerateNeed} Need */

/**
 * What decides the result of a request, as one string: the description,
 * the shape of the timeline for a picture or a video, and the length for a
 * video. (The server's key adds what only it knows — the generator, the
 * preset's revision.)
 * @param {Need} need
 * @returns {string}
 */
export function flightKey(need) {
  const { generate, width, height, fps, seconds } = need;
  const shape = generate.kind === 'speech' ? [] : [width, height];
  const length = generate.kind === 'video' ? [fps, Math.round(seconds * fps)] : [];
  return JSON.stringify([generate, ...shape, ...length]);
}

/**
 * @param {any} doc - The open document
 * @returns {Map<string, Need>} What each clip that shows a stand-in or is
 *   out of date needs, by clip id
 */
export function needsByClip(doc) {
  return new Map(generateNeeds(doc).map((need) => [need.clipId, need]));
}

/**
 * The needs grouped by what they ask for: one request serves a group.
 * @param {Need[]} needs
 * @returns {Map<string, Need[]>} By `flightKey`, in document order
 */
export function groupNeeds(needs) {
  /** @type {Map<string, Need[]>} */
  const groups = new Map();
  for (const need of needs) {
    const key = flightKey(need);
    groups.set(key, [...(groups.get(key) || []), need]);
  }
  return groups;
}
