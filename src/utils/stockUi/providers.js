/**
 * The providers of found pictures as the editor names them: the list the
 * server gives (`GET /stock/providers` — who can be asked, and in the
 * server's own words what to set for one who cannot), and the plain name
 * of a provider for a file or a credit that only carries its id.
 * Pure and isomorphic.
 * @module utils/stockUi/providers
 */

/**
 * @typedef {Object} ProviderInfo - A provider, as the server describes it
 * @property {string} id
 * @property {string} name
 * @property {boolean} available
 * @property {string} reason - Why it cannot be asked; '' when it can
 * @property {boolean} needsKey
 * @property {string} note - What its rules want said beside its results
 * @property {string} home - Its site
 */

/** The names of the providers that ship, for when the list is not at hand. */
const NAMES = Object.freeze({
  openverse: 'Openverse',
  wikimedia: 'Wikimedia Commons',
  nasa: 'NASA',
  unsplash: 'Unsplash',
  pexels: 'Pexels',
});

/**
 * A provider's plain name.
 * @param {string|undefined} id - `openverse`, or a name written by hand
 * @param {ProviderInfo[]} [known] - The server's list, when it was read
 * @returns {string} The id as written when nobody knows it; '' without one
 */
export function providerName(id, known = []) {
  if (!id) return '';
  const found = known.find((provider) => provider.id === id);
  return found?.name || (Object.hasOwn(NAMES, id) ? NAMES[id] : id);
}

/**
 * The provider a search asks: the chosen one while the server knows it,
 * otherwise the first that can be asked, otherwise the first.
 * @param {ProviderInfo[]} providers
 * @param {string} [chosen]
 * @returns {ProviderInfo|undefined}
 */
export function currentProvider(providers, chosen) {
  return (
    providers.find((provider) => provider.id === chosen) ||
    providers.find((provider) => provider.available) ||
    providers[0]
  );
}

/**
 * The providers as a list offers them: one that cannot be asked says so.
 * @param {ProviderInfo[]} providers
 * @returns {{ id: string, label: string }[]}
 */
export function providerChoices(providers) {
  return providers.map((provider) => ({
    id: provider.id,
    label: provider.available
      ? provider.name
      : `${provider.name} — ${provider.needsKey ? 'needs a key' : 'not available'}`,
  }));
}

/**
 * The honest line under the search box: what leaves this computer.
 * @param {ProviderInfo|undefined} provider
 * @returns {string}
 */
export function sentLine(provider) {
  if (!provider) return 'Nothing leaves this computer until you search.';
  if (!provider.available) return `Nothing is sent to ${provider.name}: it cannot be searched yet.`;
  return `Searching sends your words to ${provider.name}, and the small pictures of its answer load from where it keeps them. Nothing else leaves this computer.`;
}
