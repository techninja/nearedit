#!/usr/bin/env node

/**
 * Writes what the page needs of the built-in themes, from the theme data in
 * src/utils/theme/builtin/: one stylesheet a theme (src/styles/themes/),
 * the stylesheet that gathers them (src/styles/themes.css), and the script
 * the page runs before it first paints (the <script data-theme-boot> of
 * src/index.html — nothing else of that file is touched). What is written
 * is put together in src/utils/theme/generated.js.
 *
 *   node scripts/build-themes.js          write the files
 *   node scripts/build-themes.js --check  exit 1 when a file is out of date
 *
 * A test (src/utils/theme/generated.test.js) fails when they are out of date.
 * @module scripts/build-themes
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUILTIN_THEMES } from '../src/utils/theme/builtin/index.js';
import { BOOT_SCRIPT, pageWith, themeFiles } from '../src/utils/theme/generated.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PAGE = 'src/index.html';

/** @param {string} path - From the repository's root @returns {string} Its text, '' when missing */
const read = (path) =>
  existsSync(resolve(ROOT, path)) ? readFileSync(resolve(ROOT, path), 'utf8') : '';

/**
 * @returns {string[]} The files that are missing or differ from what would
 *   be written — the page among them when its boot script is out of date
 */
export function staleFiles() {
  const stale = Object.entries(themeFiles())
    .filter(([path, content]) => read(path) !== content)
    .map(([path]) => path);
  const page = read(PAGE);
  return !BOOT_SCRIPT.test(page) || pageWith(page) !== page ? [...stale, PAGE] : stale;
}

const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
  const stale = staleFiles();
  if (process.argv.includes('--check')) {
    if (stale.length)
      console.error(`Out of date: ${stale.join(', ')} — run node scripts/build-themes.js`);
    process.exit(stale.length ? 1 : 0);
  }
  const page = read(PAGE);
  if (!BOOT_SCRIPT.test(page)) {
    console.error(`${PAGE} has no <script data-theme-boot></script> to fill`);
    process.exit(1);
  }
  for (const [path, content] of Object.entries(themeFiles())) {
    mkdirSync(dirname(resolve(ROOT, path)), { recursive: true });
    if (read(path) !== content) writeFileSync(resolve(ROOT, path), content);
  }
  // Only the script between its own tags is replaced; the rest of the page is not ours.
  if (pageWith(page) !== page) writeFileSync(resolve(ROOT, PAGE), pageWith(page));
  console.log(
    `✓ Built ${BUILTIN_THEMES.length} themes → src/styles/themes/ (${stale.length} changed)`,
  );
}
