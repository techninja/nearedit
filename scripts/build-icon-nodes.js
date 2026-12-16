#!/usr/bin/env node

/**
 * Extracts all Lucide icons into a canvas-drawable node format for the
 * icon generator. Each icon becomes an array of [tag, attrs] pairs.
 * Generates src/icon-nodes.json — imported by the icon generator at runtime.
 * Runs on `npm postinstall` alongside build-icons.js.
 */

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ICONS_DIR = resolve(ROOT, 'node_modules/lucide-static/icons');
const OUT = resolve(ROOT, 'src/icon-nodes.json');

const DRAWABLE = new Set(['path', 'circle', 'ellipse', 'line', 'rect', 'polyline', 'polygon']);

/**
 * Parse the attributes of one SVG element tag into a plain object.
 * @param {string} tag - The full opening tag string, e.g. `<path d="..." />`
 * @returns {Record<string, string>}
 */
function parseAttrs(tag) {
  const attrs = {};
  const re = /([\w-]+)="([^"]*)"/g;
  let m;
  while ((m = re.exec(tag)) !== null) attrs[m[1]] = m[2];
  return attrs;
}

/** @type {Record<string, [string, Record<string, string>][]>} */
const nodes = {};

for (const file of readdirSync(ICONS_DIR).filter((f) => f.endsWith('.svg'))) {
  const name = basename(file, '.svg');
  const svg = readFileSync(resolve(ICONS_DIR, file), 'utf-8');
  const re = new RegExp(`<(${[...DRAWABLE].join('|')})(\\s[^>]*)?\\/?>`, 'g');
  const icon = [];
  let m;
  while ((m = re.exec(svg)) !== null) {
    const tag = m[1];
    const attrs = m[2] ? parseAttrs(m[2]) : {};
    icon.push([tag, attrs]);
  }
  if (icon.length) nodes[name] = icon;
}

writeFileSync(OUT, JSON.stringify(nodes));
console.log(`✓ Built ${Object.keys(nodes).length} icon nodes → src/icon-nodes.json`);
