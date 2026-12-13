/**
 * The stage: the controller behind the timeline canvas. It sizes the canvas
 * (device-pixel-ratio aware), redraws it with `requestAnimationFrame` only
 * when something changed — the document, the view, the theme, the size, a
 * thumbnail, waveform or rendering arriving, a playback frame — and keeps the playhead
 * on screen during playback. Pointer handling lives in `interaction/`.
 * @module utils/timeline/stage
 */

import { store } from 'hybrids';
import UserPrefs from '#store/UserPrefs.js';
import { getDoc } from '#utils/editor/session.js';
import { emptyOverlay } from './draw/scene.js';
import { laneHeightFor } from './laneSize.js';
import { layoutLanes } from './layout.js';
import { noFrames } from './surface.js';
import { currentViewport } from './scroll.js';
import { attachLoop } from './stageLoop.js';

/**
 * What the stage asks of the component that hosts it.
 * @typedef {Object} StageUi
 * @property {(x: number, y: number, hit: import('./hitTest.js').Hit) => void} openMenu -
 *   Context menu at a client position
 * @property {(markerId: string) => void} renameMarker - Start inline rename
 * @property {(regionId: string) => void} renameRegion - The same for a region
 */

/**
 * @typedef {Object} Stage
 * @property {HTMLCanvasElement} canvas
 * @property {StageUi} ui
 * @property {boolean} coarse - The primary pointer is a finger
 * @property {number} laneHeight - Follows the track-height preference
 * @property {import('./draw/scene.js').Overlay} overlay
 * @property {any} press - The pointer press in progress (interaction/pointer.js)
 * @property {{ clientX: number, clientY: number }|null} hover - Where the pointer rests
 * @property {import('./surface.js').FrameStats} stats - Draw cost, ms
 * @property {() => void} invalidate - Ask for a redraw on the next frame
 * @property {(coarse?: boolean) => import('./hitTest.js').Geometry} geometry
 * @property {() => void} destroy
 */

/**
 * Bind a canvas.
 * @param {HTMLCanvasElement} canvas - Sized by CSS; the stage sets its backing store
 * @param {StageUi} ui
 * @returns {Stage}
 */
export function createStage(canvas, ui) {
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  /** @type {Stage} */
  const stage = {
    canvas,
    ui,
    coarse,
    get laneHeight() {
      return laneHeightFor(store.get(UserPrefs), coarse);
    },
    overlay: emptyOverlay(),
    press: null,
    hover: null,
    stats: noFrames(),
    invalidate() {},
    geometry(touch = coarse) {
      const doc = getDoc();
      const lanes = layoutLanes(doc.tracks, stage.laneHeight);
      return { vp: currentViewport(), lanes, doc, coarse: touch };
    },
    destroy() {},
  };

  const destroyLoop = attachLoop(stage);
  stage.destroy = destroyLoop;
  return stage;
}
