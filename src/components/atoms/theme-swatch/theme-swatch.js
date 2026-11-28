/**
 * Theme swatch atom — a theme shown by its own colours, as a miniature of
 * the editor: its ground, a panel in its surface colour with letters in
 * its text colour, a dot of its accent, and three clips (video, audio,
 * picture) on a strip. `colors` is what `GET /api/themes` gives as
 * `swatches`. It is a picture, not a control: the theme's name stands
 * beside it.
 * @module components/atoms/theme-swatch
 */

import { html, define } from 'hybrids';

/**
 * @typedef {Object} ThemeSwatchHost
 * @property {Record<string, string>} colors - bg, surface, text, accent, clipVideo,
 *   clipAudio, clipImage — each `#rrggbb`
 * @property {'md'|'lg'} size
 */

/** What is painted, and the role that paints it. */
const PARTS = {
  '--theme-swatch-bg': 'bg',
  '--theme-swatch-surface': 'surface',
  '--theme-swatch-text': 'text',
  '--theme-swatch-accent': 'accent',
  '--theme-swatch-video': 'clipVideo',
  '--theme-swatch-audio': 'clipAudio',
  '--theme-swatch-image': 'clipImage',
};

/** A colour as a theme gives it; anything else is not put into a style. */
const COLOUR = /^#[0-9a-f]{3,8}$/i;

/**
 * @param {Record<string, string>} colors
 * @returns {Record<string, string>} Custom properties for the box; a colour that is
 *   missing or is not a colour is left out (the stylesheet has a neutral stand-in)
 */
function paint(colors) {
  /** @type {Record<string, string>} */
  const style = {};
  for (const [property, role] of Object.entries(PARTS)) {
    style[property] = COLOUR.test(String(colors?.[role])) ? colors[role] : '';
  }
  return style;
}

/** @type {import('hybrids').Component<ThemeSwatchHost>} */
export default define({
  tag: 'theme-swatch',
  colors: { value: /** @type {Record<string, string>} */ ({}) },
  size: 'md',
  render: {
    value: ({ colors }) => html`
      <span class="theme-swatch-box" style="${paint(colors)}" aria-hidden="true">
        <span class="theme-swatch-surface">Aa</span>
        <span class="theme-swatch-accent"></span>
        <span class="theme-swatch-clips"><i></i><i></i><i></i></span>
      </span>
    `,
    shadow: false,
  },
});
