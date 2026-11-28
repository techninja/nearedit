/**
 * A theme's colours as a `<theme-swatch>`, in a template of its own.
 *
 * Why not write the element where it is used: hybrids compiles a template
 * in "table mode" from the point where an opening tag that starts like a
 * table's — `<th…`, `<tr…`, `<td…`, `<table…` — seems to be followed by
 * an expression, and `<theme-swatch size="lg" …>` followed by any later
 * expression after a `>` can read that way (the quotes in between are
 * paired up loosely). From there on the expressions inside attributes
 * break. A template that holds nothing after the element cannot go wrong.
 * @module utils/themeUi/swatch
 */

import { html } from 'hybrids';
import '#atoms/theme-swatch/index.js';

/**
 * @param {Record<string, string>} colors - As `GET /api/themes` gives them (`swatches`)
 * @param {'md'|'lg'} [size]
 * @returns {import('hybrids').UpdateFunctionWithMethods<any>}
 */
export const swatch = (colors, size = 'md') =>
  html`<theme-swatch size="${size}" colors="${colors}"></theme-swatch>`;
