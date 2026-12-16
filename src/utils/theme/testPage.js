/**
 * A stand-in for the page, for tests that run in Node: a root element that
 * keeps attributes and custom properties, a localStorage, a system that
 * asks for light or dark and more contrast or not. Not a test file itself.
 * @module utils/theme/testPage
 */

/**
 * @returns {{ attrs: Record<string, string>, props: Map<string, string>,
 *   getAttribute: (name: string) => string|null, setAttribute: (name: string, value: string) => void,
 *   style: { length: number, item: (i: number) => string,
 *     removeProperty: (name: string) => void, setProperty: (name: string, value: string) => void },
 *   custom: () => [string, string][] }}
 *   What `paintTheme` needs of a root element, with what was set on it: `props` holds
 *   every property of its style, `custom()` the custom properties among them
 */
export function fakeRoot() {
  /** @type {Record<string, string>} */
  const attrs = {};
  /** @type {Map<string, string>} */
  const props = new Map();
  return {
    ...{ attrs, props },
    getAttribute: (name) => attrs[name] ?? null,
    setAttribute: (name, value) => void (attrs[name] = String(value)),
    style: {
      get length() {
        return props.size;
      },
      item: (i) => [...props.keys()][i],
      removeProperty: (name) => void props.delete(name),
      setProperty: (name, value) => void props.set(name, value),
    },
    custom: () => [...props].filter(([name]) => name.startsWith('--')),
  };
}

/**
 * @param {Record<string, unknown>} [initial] - Key → value, stored as JSON
 * @returns {{ getItem: (key: string) => string|null, setItem: (key: string, value: string) => void,
 *   removeItem: (key: string) => void, read: (key: string) => any }}
 */
export function fakeStorage(initial = {}) {
  const memory = new Map(
    Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]),
  );
  return {
    getItem: (key) => (memory.has(key) ? memory.get(key) : null),
    setItem: (key, value) => void memory.set(key, String(value)),
    removeItem: (key) => void memory.delete(key),
    read: (key) => JSON.parse(memory.get(key) ?? 'null'),
  };
}

/**
 * @param {{ dark?: boolean, contrast?: boolean }} look - What the system asks for
 * @returns {(query: string) => { matches: boolean, addEventListener: () => void,
 *   removeEventListener: () => void }} A `matchMedia`
 */
export function fakeMatchMedia(look) {
  return (query) => ({
    matches: /prefers-contrast: more/.test(query) ? Boolean(look.contrast) : Boolean(look.dark),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
}
