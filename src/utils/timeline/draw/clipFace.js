/**
 * The face of a clip in the timeline: the name written on it, the colour
 * of its body by what kind of clip it is, and — for a clip given a colour
 * of its own — the inks that read on that colour.
 * @module utils/timeline/draw/clipFace
 */

import { isElementClip } from '#utils/brand/clip.js';
import { contrastRatio, readableOn } from '#utils/brand/color.js';
import { clipKind } from '#utils/edl/factory.js';
import { isMusicClip } from '#utils/music/clip.js';
import { TEXT_CONTRAST } from '#utils/theme/contrast.js';
import { DERIVED } from '#utils/theme/derived.js';
import { generatorLabel } from '#utils/timeline/clipMarks.js';
import { musicLabel } from '#utils/timeline/clipMarksMusic.js';
import { webLabel } from '#utils/timeline/clipMarksWeb.js';
import { isWebClip } from '#utils/web/clip.js';
import { elementLabel } from './elementClip.js';

/** @typedef {import('./scene.js').Scene} Scene */

/** What a theme derives from the label colour of clips: palette key → custom property. */
const FROM_LABEL = {
  clipShade: '--color-clip-shade',
  clipTextInverse: '--color-clip-text-inverse',
};

/** @type {WeakMap<object, Map<string, any>>} Palettes made for clip colours, by the theme's palette */
const ownPalettes = new WeakMap();

/**
 * @param {import('#utils/edl/types.js').Clip} clip
 * @returns {string} The name shown on the clip
 */
export function clipLabel(clip) {
  if (isWebClip(clip)) return webLabel(clip);
  if (isMusicClip(clip)) return musicLabel(clip);
  if (isElementClip(clip)) return elementLabel(clip);
  if (clip.label) return clip.label;
  if (clip.sourceFile) return clip.sourceFile.split(/[\\/]/).pop();
  if (clip.generator?.type) return generatorLabel(clip.generator);
  return clip.text?.content?.split('\n')[0] || clip.prompt || clip.intent || 'Placeholder';
}

/**
 * The colour of a clip's body.
 * @param {Scene} scene
 * @param {import('#utils/edl/types.js').Clip} clip
 * @param {import('#utils/edl/types.js').Track} track
 * @returns {string}
 */
export function clipColor(scene, clip, track) {
  const kind = isWebClip(clip) ? 'web' : isMusicClip(clip) ? 'music' : clipKind(clip, track);
  return clip.color || scene.palette[kind];
}

/**
 * The ink for a name written on a colour: the theme's label colour, which
 * is made for the theme's own clip and marker colours — or, on a colour
 * the document gives (a clip's, a marker's) that it does not read on,
 * black or white, whichever does.
 * @param {Scene['palette']} palette
 * @param {string} [color] - The document's colour; '' when it has none
 * @returns {string}
 */
export function labelInk(palette, color) {
  if (!color || contrastRatio(palette.clipText, color) >= TEXT_CONTRAST) return palette.clipText;
  return readableOn(color);
}

/**
 * The scene to draw a clip with. A clip may be given a colour of its own
 * (the inspector's "Colour"), and the theme's label colour need not read
 * on it: its name, marks and badges are then drawn in black or white,
 * whichever reads, with the shade and the inverse that follow from that by
 * the theme's own rules. No colour is chosen here.
 * @param {Scene} scene
 * @param {import('#utils/edl/types.js').Clip} clip
 * @returns {Scene} The scene itself for any other clip
 */
export function faceScene(scene, clip) {
  const { palette } = scene;
  const ink = labelInk(palette, clip.color);
  if (ink === palette.clipText) return scene;
  const made = ownPalettes.get(palette) || new Map();
  ownPalettes.set(palette, made);
  if (!made.has(clip.color)) {
    const roles = { clipText: ink };
    const follows = Object.entries(FROM_LABEL).map(([key, token]) => {
      const rule = DERIVED.find((derived) => derived.token === token);
      return [key, rule ? rule.value(roles, 'dark') : palette[key]];
    });
    made.set(clip.color, { ...palette, ...roles, ...Object.fromEntries(follows) });
  }
  return { ...scene, palette: made.get(clip.color) };
}
