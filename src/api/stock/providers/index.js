/**
 * The providers of found pictures, behind one interface (`common.js` §
 * Provider): each says whether it can be used, searches, and gives the
 * file of one picture with where it came from. Another provider is added
 * by writing a module like these and listing it here.
 * Contract: docs/app-spec/STOCK.md § Providers.
 * @module api/stock/providers
 */

import nasa from './nasa.js';
import openverse from './openverse.js';
import pexels from './pexels.js';
import unsplash from './unsplash.js';
import wikimedia from './wikimedia.js';

/** In the order they are offered: those that need no key first. */
export const PROVIDERS = Object.freeze([openverse, wikimedia, nasa, unsplash, pexels]);

/**
 * @param {unknown} id
 * @returns {import('./common.js').Provider|undefined}
 */
export function providerById(id) {
  return PROVIDERS.find((provider) => provider.id === id);
}

/**
 * The providers as the interface is told about them — never a key.
 * @param {import('./common.js').Ctx['config']} config
 * @returns {{ id: string, name: string, available: boolean, reason: string, needsKey: boolean,
 *   kinds: string[], note: string, home: string }[]}
 */
export function describeProviders(config) {
  return PROVIDERS.map((provider) => {
    const reason = provider.missing(config);
    const { id, name, needsKey, kinds, note, home } = provider;
    return { id, name, available: !reason, reason, needsKey, kinds, note, home };
  });
}
