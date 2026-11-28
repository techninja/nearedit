/**
 * What a take was made from, read from the server once for each take
 * (`GET /generate/meta`): the description of that moment, so that a clip
 * which is out of date can say what changed since. Asked for when somebody
 * first shows the take; everyone who watches `takeMeta` hears the answer.
 * Contract: docs/app-spec/GENERATE.md § Server.
 * @module utils/generateUi/meta
 */

import { api, query } from '#utils/api/http.js';
import { createObservable } from '#utils/ui/observable.js';

/**
 * @typedef {Object} TakeMeta
 * @property {Record<string, any>} byKey - Take key → what it was made from
 *   (the `request` of its description on disk); null when it is not known
 */

/** @type {import('#utils/ui/observable.js').Observable<TakeMeta>} */
export const takeMeta = createObservable({ byKey: {} });

/** @type {Set<string>} Asked for, answered or not */
const asked = new Set();

/**
 * What a take was made from, when it is known already; asks otherwise.
 * @param {string} projectId
 * @param {string} key - The take's key
 * @returns {Record<string, any>|null} null until the answer is there, and
 *   for a take the server knows nothing about
 */
export function madeFrom(projectId, key) {
  const { byKey } = takeMeta.get();
  if (key in byKey || !projectId || !key) return byKey[key] || null;
  if (asked.has(key)) return null;
  asked.add(key);
  api(`/generate/meta${query({ projectId, key })}`)
    .then((meta) => meta?.request || null)
    .catch((err) => {
      console.warn(`[generate] nothing known about take ${key}:`, err?.message || err);
      return null;
    })
    .then((request) => takeMeta.set(({ byKey: held }) => ({ byKey: { ...held, [key]: request } })));
  return null;
}

/** Forget everything (tests). */
export function resetTakeMeta() {
  asked.clear();
  takeMeta.set({ byKey: {} });
}
