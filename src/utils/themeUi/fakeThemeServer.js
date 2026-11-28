/**
 * A stand-in for the server's theme routes in tests: `fetch` answered from
 * a library kept in memory, with the real theme model — the same reading
 * of Base16 schemes and Design Tokens files, the same problems and custom
 * properties — so the menu and its state can run without a server. Not
 * part of the runtime API — import it from tests.
 * @module utils/themeUi/fakeThemeServer
 */

import { parseBase16 } from '#utils/theme/base16.js';
import { fromBase16 } from '#utils/theme/base16Map.js';
import { BUILTIN_THEMES, builtinTheme } from '#utils/theme/builtin/index.js';
import { fromDesignTokens, toDesignTokens } from '#utils/theme/designTokens.js';
import { normalizeTheme, themeIdFrom } from '#utils/theme/model.js';
import { idProblem, validateTheme } from '#utils/theme/validate.js';
import { themeVariables } from '#utils/theme/variables.js';
import { SWATCH_ROLES } from './entries.js';

/** @type {(path: string, message: string) => [number, any]} */
const refuse = (path, message) => [
  422,
  { error: 'The theme does not validate', problems: [{ path, message, level: 'error' }] },
];

/**
 * @param {string} text
 * @returns {{ format: string, tokens: any, notes: string[] }|{ refused: [number, any] }}
 */
function readText(text) {
  if (text.trimStart().startsWith('{')) {
    try {
      return { format: 'tokens', tokens: JSON.parse(text), notes: [] };
    } catch (err) {
      return { refused: refuse('text', `is not JSON: ${err.message}`) };
    }
  }
  const { scheme, problem } = parseBase16(text);
  if (!scheme) return { refused: refuse('text', `is not a Base16 scheme: it ${problem}`) };
  const { theme, notes } = fromBase16(scheme);
  return { format: 'base16', tokens: toDesignTokens(normalizeTheme(theme, '')), notes };
}

/**
 * Replace `fetch` with a theme server kept in memory.
 * @param {{ library?: Record<string, string|object>, down?: boolean }} [start] - The
 *   library: id → the text of a file (a Base16 scheme or a Design Tokens file), or a
 *   Design Tokens document as if put there by hand, broken or not; `down`: the list
 *   cannot be read (500)
 * @returns {{ calls: { method: string, path: string, body: any }[],
 *   library: Record<string, any>, restore: () => void }} `library` holds the stored
 *   Design Tokens documents by id
 */
export function fakeThemeServer(start = {}) {
  const original = globalThis.fetch;
  /** @type {Record<string, any>} */
  const library = {};
  /** @type {{ method: string, path: string, body: any }[]} */
  const calls = [];
  /** @type {(id: string) => any} */
  const written = (id) =>
    builtinTheme(id) || (library[id] && { ...fromDesignTokens(library[id]).theme, id });
  /** @type {(id: string, tokens: any, source?: string) => any} */
  const describe = (id, tokens, source = 'library') => {
    const read =
      source === 'builtin' ? { theme: builtinTheme(id), problems: [] } : fromDesignTokens(tokens);
    const mine = { ...read.theme, id };
    const { problems, effective } = validateTheme(mine, { find: written });
    const { name, description, scheme, roles, chain } = effective;
    const theme = normalizeTheme(mine, id);
    return {
      ...{ id, source, name, description, scheme, extends: theme.extends, theme, tokens, roles },
      ...{ variables: themeVariables(effective), chain, problems: [...read.problems, ...problems] },
    };
  };
  /** @type {(id: string) => any} */
  const open = (id) =>
    builtinTheme(id) ? describe(id, null, 'builtin') : describe(id, library[id]);
  const list = () =>
    [...BUILTIN_THEMES.map((theme) => theme.id), ...Object.keys(library).sort()].map((id) => {
      const { roles, problems, ...rest } = open(id);
      const swatches = Object.fromEntries(SWATCH_ROLES.map((role) => [role, roles[role]]));
      const errors = problems.filter((/** @type {any} */ p) => p.level === 'error').length;
      const { name, description, scheme, source } = rest;
      const more = { extends: rest.extends, swatches, problems: problems.length, errors };
      return { id, name, description, scheme, source, ...more };
    });
  /** @type {(body: any) => any} */
  const bring = (body) => {
    const read = readText(String(body?.text ?? ''));
    if ('refused' in read) return read.refused;
    const renamed = String(body.name || '').trim();
    const own = fromDesignTokens(read.tokens).theme.name;
    const id = body.id ?? themeIdFrom(renamed || own);
    if (idProblem(id)) return refuse('id', `${idProblem(id)} — give the theme an id`);
    if (builtinTheme(id)) return refuse('id', `"${id}" is a built-in theme: choose another id`);
    const ext = { ...read.tokens.$extensions, nearedit: { ...read.tokens.$extensions?.nearedit } };
    if (renamed) ext.nearedit.name = renamed;
    const tokens = { ...read.tokens, $extensions: ext };
    const answer = { ...describe(id, tokens), format: read.format, notes: read.notes };
    if (!body.store) return { ...answer, stored: false };
    if (library[id] && !body.replace) {
      return [409, { error: `A theme with the id "${id}" is in the library` }];
    }
    if (answer.problems.some((/** @type {any} */ p) => p.level === 'error')) {
      return [422, { error: 'The theme does not validate', problems: answer.problems }];
    }
    library[id] = tokens;
    return [201, { ...describe(id, tokens), format: read.format, notes: read.notes, stored: true }];
  };
  for (const [id, file] of Object.entries(start.library || {})) {
    if (typeof file === 'string') bring({ text: file, id, store: true });
    else library[id] = file;
  }

  globalThis.fetch = /** @type {any} */ (
    async (/** @type {any} */ input, /** @type {any} */ init = {}) => {
      const url = new URL(String(input), 'http://localhost');
      const path = decodeURIComponent(url.pathname);
      if (!path.startsWith('/api/')) return original(input, init);
      const method = (init.method || 'GET').toUpperCase();
      const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({ method, path, body });
      const id = /^\/api\/themes\/([^/]+)$/.exec(path)?.[1] || '';
      /** @type {any} */
      let answer = [404, { error: 'Theme not found' }];
      if (path === '/api/themes')
        answer = start.down ? [500, { error: 'No library' }] : { themes: list() };
      else if (path === '/api/themes/import' && method === 'POST') answer = bring(body);
      else if (method === 'DELETE' && library[id]) answer = (delete library[id], [204, null]);
      else if (method === 'GET' && written(id)) answer = open(id);
      const [status, json] = Array.isArray(answer) ? answer : [200, answer];
      return new Response(json === null ? null : JSON.stringify(json), { status });
    }
  );
  return { calls, library, restore: () => void (globalThis.fetch = original) };
}
