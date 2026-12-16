/**
 * Fixtures for the theme route tests: a sandbox whose data directory holds
 * the library, with the theme routes served from it. Not a test file itself.
 * @module api/themes/testkit
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { call, createSandbox, serve } from '../../../tests/server/helpers.js';
import { themesRouter } from '../themes.js';

/**
 * @param {string} name
 * @returns {Promise<{ dir: string, get: (path: string) => Promise<any>,
 *   put: (path: string, body: unknown) => Promise<any>, post: (path: string, body: unknown) => Promise<any>,
 *   del: (path: string) => Promise<any>, write: (file: string, content: unknown) => string,
 *   close: () => Promise<void> }>} `dir`: the library folder (not created
 *   yet); `write` puts a file there by hand, as a person would
 */
export async function createThemeSandbox(name) {
  const box = createSandbox(name);
  delete process.env.NEAREDIT_THEMES_DIR;
  const dir = join(box.data, 'themes');
  const api = await serve(themesRouter);
  return {
    dir,
    get: (path) => call(api.url, 'GET', `/api${path}`),
    put: (path, body) => call(api.url, 'PUT', `/api${path}`, body),
    post: (path, body) => call(api.url, 'POST', `/api${path}`, body),
    del: (path) => call(api.url, 'DELETE', `/api${path}`),
    write(file, content) {
      mkdirSync(dir, { recursive: true });
      const text = typeof content === 'string' ? content : JSON.stringify(content);
      writeFileSync(join(dir, file), text);
      return join(dir, file);
    },
    async close() {
      await api.close();
      box.cleanup();
    },
  };
}
