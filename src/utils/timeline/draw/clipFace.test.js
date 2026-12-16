import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { contrastRatio } from '#utils/brand/color.js';
import { testClip, testEdl } from '#utils/edl/testkit.js';
import { BUILTIN_THEMES, effectiveTheme, themeVariables } from '#utils/theme/index.js';
import { TOKENS } from '#utils/timeline/palette.js';
import { drawClip } from './clipBody.js';
import { clipColor, faceScene } from './clipFace.js';

/** The timeline's palette as a built-in theme gives it. */
function paletteOf(id) {
  const theme = effectiveTheme(BUILTIN_THEMES.find((each) => each.id === id));
  const variables = themeVariables(theme);
  return Object.fromEntries(Object.entries(TOKENS).map(([key, token]) => [key, variables[token]]));
}

/** A canvas context that remembers the colour each text was written in. */
function recorder() {
  const inks = {};
  const ctx = new Proxy(
    { canvas: {} },
    {
      get: (target, key) => {
        if (key === 'measureText') return (text) => ({ width: String(text).length * 6 });
        if (key === 'fillText') return (text) => void (inks[text] = target.fillStyle);
        return key in target ? target[key] : () => {};
      },
      set: (target, key, value) => Reflect.set(target, key, value),
    },
  );
  return { ctx, inks };
}

const DARK = '#1e293b';
const LIGHT = '#fde68a';

describe('a clip of its own colour', () => {
  it('keeps the theme’s inks where its label colour reads on the clip', () => {
    for (const [id, color] of [
      ['studio', LIGHT],
      ['daylight', DARK],
    ]) {
      const scene = /** @type {any} */ ({ palette: paletteOf(id) });
      assert.equal(faceScene(scene, /** @type {any} */ ({ color })), scene, id);
      assert.equal(faceScene(scene, /** @type {any} */ ({ color: '' })), scene, id);
    }
  });

  it('is written on in black or white, whichever reads, in every built-in theme', () => {
    for (const theme of BUILTIN_THEMES) {
      const palette = paletteOf(theme.id);
      for (const color of [DARK, LIGHT, '#808080', '#ef4444']) {
        const face = faceScene(/** @type {any} */ ({ palette }), /** @type {any} */ ({ color }));
        const ratio = contrastRatio(face.palette.clipText, color);
        assert.ok(ratio >= 4.5, `${theme.id}: ${face.palette.clipText} on ${color} is ${ratio}`);
      }
    }
  });

  it('takes the shade and the inverse that go with its ink, by the theme’s rules', () => {
    const studio = paletteOf('studio');
    const daylight = paletteOf('daylight');
    const onDark = faceScene(
      /** @type {any} */ ({ palette: studio }),
      /** @type {any} */ ({ color: DARK }),
    );
    assert.notEqual(onDark.palette.clipText, studio.clipText);
    assert.equal(onDark.palette.clipShade, daylight.clipShade, 'the shade under light labels');
    assert.equal(contrastRatio(onDark.palette.clipTextInverse, onDark.palette.clipText), 21);
    assert.equal(onDark.palette.video, studio.video, 'nothing else changes');
    const again = faceScene(
      /** @type {any} */ ({ palette: studio }),
      /** @type {any} */ ({ color: DARK }),
    );
    assert.equal(again.palette, onDark.palette, 'made once a colour');
  });

  it('is drawn with those inks: its name reads on its colour', () => {
    const doc = testEdl({
      v1: [testClip('c', 0, 10, { sourceFile: '', text: { content: 'Night' }, color: DARK })],
    });
    const { ctx, inks } = recorder();
    const palette = paletteOf('studio');
    const vp = { pps: 40, scrollX: 0, scrollY: 0, width: 800, height: 300 };
    const scene = { ctx, vp, doc, palette, selected: new Set(), overlay: {}, durations: {} };
    drawClip(/** @type {any} */ (scene), doc.tracks[0], 0, { y: 30, height: 50 });
    assert.equal(
      clipColor(/** @type {any} */ (scene), doc.tracks[0].clips[0], doc.tracks[0]),
      DARK,
    );
    assert.ok(contrastRatio(inks.Night, DARK) >= 4.5, `${inks.Night} on ${DARK}`);
    assert.ok(
      contrastRatio(palette.clipText, DARK) < 4.5,
      'which the theme’s label colour would not',
    );
  });
});
