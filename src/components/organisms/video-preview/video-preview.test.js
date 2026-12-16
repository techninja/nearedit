import { fixture, expect, waitUntil } from '@open-wc/testing';
import { store } from 'hybrids';
import ViewState from '#store/ViewState.js';
import ProjectState from '#store/ProjectState.js';
import { createClip, createEdl, createTrack } from '#utils/edl/factory.js';
import { deepFreeze } from '#utils/edl/testkit.js';
import * as session from '#utils/editor/session.js';
import * as transport from '#utils/playback/transport.js';
import { createPreviewSurface } from '#utils/playback/previewSurface.js';
import { previewSurface } from './video-preview.js';

// ── fake stream factory ───────────────────────────────────────────────────────
// Injected via createPreviewSurface's streamFactory param in tests that
// mount the surface directly. For component-level tests we patch the module.

/**
 * A fake openPreview that delivers one solid-colour bitmap on seek/play.
 * @param {string} color - CSS colour to fill the bitmap with
 * @returns {{ factory: Function, lastSeek: () => number|null }}
 */
function fakeStream(color = '#00ff00') {
  let frameCallback = null;
  let readyCallback = null;
  let lastSeek = null;

  const factory = () => ({
    seek(time) {
      lastSeek = time;
      // Deliver a bitmap asynchronously (matches real behaviour)
      Promise.resolve().then(async () => {
        if (!frameCallback) return;
        const canvas = Object.assign(document.createElement('canvas'), { width: 2, height: 2 });
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 2, 2);
        const bitmap = await createImageBitmap(canvas);
        frameCallback({ time, bitmap, ms: { decode: 0, compose: 0, encode: 0 } });
      });
    },
    paintAt(time) { this.seek(time); },
    play(time) { this.seek(time); },
    stop() {},
    preroll() { return Promise.resolve(); },
    startPlay() {},
    invalidate() {},
    setLoop() {},
    onFrame(cb) { frameCallback = cb; },
    onReady(cb) { readyCallback = cb; void readyCallback?.(); },
    onBufferChange() {},
    onCacheProgress() {},
    close() {},
  });

  return { factory, lastSeek: () => lastSeek };
}

/** Load the component's real stylesheet. */
function loadStyles() {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./video-preview.css', import.meta.url).href;
    link.onload = resolve;
    link.onerror = reject;
    document.head.append(link);
  });
}

async function mount(tracks, resolution = '1280x720') {
  transport.stop();
  session.loadDoc(deepFreeze(createEdl({ tracks, resolution })));
  await store.set(ViewState, {
    playheadPosition: 0,
    cursorPosition: 0,
    playing: false,
    loopEnabled: false,
  });
  await store.set(ProjectState, { projectId: 'test-project', adaptationId: 'test-adaptation' });
  const stage = await fixture(
    '<div style="display:flex;width:320px;height:180px"><video-preview></video-preview></div>',
  );
  const el = stage.querySelector('video-preview');
  await waitUntil(() => previewSurface(el), 'surface was not created');
  return el;
}

/** Centre pixel of the preview canvas as [r, g, b]. */
function centre(el) {
  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const data = ctx.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data;
  return [data[0], data[1], data[2]];
}

describe('video-preview', () => {
  before(loadStyles);
  afterEach(() => transport.stop());

  it('renders a labelled canvas and the playhead timecode', async () => {
    const el = await mount([
      createTrack('video', {
        clips: [createClip({ clipId: 'a', timelineStart: 0, timelineEnd: 4 })],
      }),
    ]);
    const canvas = el.querySelector('canvas');
    expect(canvas).to.exist;
    expect(canvas.getAttribute('aria-label')).to.equal('Program preview');
    expect(el.querySelector('.preview-timecode').textContent.trim()).to.equal('00:00:00:00');
    transport.seek(1.5);
    await waitUntil(
      () => el.querySelector('.preview-timecode').textContent.trim() === '00:00:01:15',
    );
  });

  it('sizes the canvas to its container at the adaptation aspect ratio', async () => {
    const el = await mount([createTrack('video', { clips: [] })]);
    const canvas = el.querySelector('canvas');
    await waitUntil(() => canvas.style.width === '320px', 'canvas never fitted the container');
    expect(canvas.style.height).to.equal('180px');
    expect(canvas.width / canvas.height).to.be.closeTo(16 / 9, 0.02);
    session.edit((doc) => ({ ...doc, resolution: '1080x1920' }));
    await waitUntil(
      () => canvas.style.height === '180px' && canvas.style.width === '101px',
      'not refitted to 9:16',
    );
    expect(canvas.width / canvas.height).to.be.closeTo(9 / 16, 0.02);
  });

  it('stops playback and releases its surface when disconnected', async () => {
    const el = await mount([createTrack('video', { clips: [] })]);
    el.remove();
    await waitUntil(() => !previewSurface(el), 'surface still held after disconnect');
  });

  // ── surface unit tests with injected fake stream ──────────────────────────

  it('paints a bitmap on seek and increments the paint counter', async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    const box = document.createElement('div');
    Object.defineProperty(box, 'clientWidth', { value: 320 });
    Object.defineProperty(box, 'clientHeight', { value: 180 });
    document.body.append(box);
    box.append(canvas);

    const { factory } = fakeStream('#ff0000');
    const surface = createPreviewSurface(
      canvas,
      box,
      { projectId: 'p', adaptationId: 'a' },
      factory,
    );

    const doc = createEdl({ resolution: '1280x720' });
    surface.show(doc, 0);

    await waitUntil(() => surface.compositor.stats().paints === 1, 'bitmap never painted');
    const [r] = centre({ querySelector: (s) => canvas });
    expect(r).to.be.greaterThan(200); // red channel from #ff0000

    surface.destroy();
    box.remove();
  });

  it('resets play state and seeks on show() after play()', async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
    const box = document.createElement('div');
    Object.defineProperty(box, 'clientWidth', { value: 320 });
    Object.defineProperty(box, 'clientHeight', { value: 180 });
    document.body.append(box);
    box.append(canvas);

    const { factory, lastSeek } = fakeStream();
    const surface = createPreviewSurface(
      canvas,
      box,
      { projectId: 'p', adaptationId: 'a' },
      factory,
    );

    const doc = createEdl({ resolution: '1280x720' });
    surface.play(doc, 1.0);
    expect(surface._playing).to.equal(true);

    surface.show(doc, 2.0);
    expect(surface._playing).to.equal(false);
    await waitUntil(() => lastSeek() === 2.0, 'seek not sent after show()');

    surface.destroy();
    box.remove();
  });
});
