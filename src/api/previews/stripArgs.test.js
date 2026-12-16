import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cellTimes, joinArgs, seekArgs, stripPasses } from './stripArgs.js';

const HD = 1920 * 1080;
const UHD = 3840 * 2160;
const EIGHT_K = 7680 * 4320;

describe('a filmstrip in passes', () => {
  it('takes each cell at the middle of its part of the clip', () => {
    assert.deepEqual(cellTimes(10, 4), [1.25, 3.75, 6.25, 8.75]);
    assert.deepEqual(cellTimes(3, 1), [1.5]);
  });

  it('opens as many decoders at once as the size of the picture allows', () => {
    const sizes = (pixels, cols = 40) =>
      stripPasses(cellTimes(60, cols), pixels).map((pass) => pass.length);
    assert.deepEqual(sizes(HD), [8, 8, 8, 8, 8]);
    assert.deepEqual(sizes(1280 * 720), [8, 8, 8, 8, 8]);
    assert.deepEqual(sizes(UHD), Array(10).fill(4));
    assert.deepEqual(sizes(EIGHT_K, 10), Array(10).fill(1));
    assert.deepEqual(sizes(8192 * 4320, 3), [1, 1, 1], 'never none, however large');
    assert.deepEqual(sizes(UHD, 10), [4, 4, 2]);
    assert.deepEqual(sizes(0, 10), [8, 2], 'a size the probe did not say is taken as small');
  });

  it('keeps every cell, once, in order', () => {
    const times = cellTimes(90, 40);
    for (const pixels of [HD, UHD, EIGHT_K]) {
      assert.deepEqual(stripPasses(times, pixels).flat(), times);
    }
  });

  it('is one pass when the strip is short', () => {
    assert.equal(stripPasses(cellTimes(5, 4), UHD).length, 1);
    assert.equal(stripPasses(cellTimes(5, 8), HD).length, 1);
    assert.equal(stripPasses(cellTimes(5, 1), EIGHT_K).length, 1);
  });

  it('seeks once per cell, with a bounded decoder each', () => {
    const args = seekArgs('/media/a.mp4', [1, 2.5], 90);
    assert.equal(args.filter((arg) => arg === '-i').length, 2);
    const threads = (list) => list.filter((_, i) => list[i - 1] === '-threads');
    assert.deepEqual(threads(args), ['2', '2'], 'a small picture: two threads a decoder');
    assert.deepEqual(threads(seekArgs('/media/a.mp4', [1, 2.5], 90, UHD)), ['4', '4']);
    assert.deepEqual(args.slice(args.indexOf('-ss'), args.indexOf('-ss') + 2), ['-ss', '1.000']);
    assert.match(args.at(-1), /\[c0\]\[c1\]hstack=inputs=2\[out\]$/);
    assert.match(seekArgs('/media/a.mp4', [1], 90).at(-1), /^\[0:v:0\]scale=[^;]+\[out\]$/);
  });

  it('joins the tiles side by side in their order', () => {
    const args = joinArgs(['/t/0.mkv', '/t/1.mkv', '/t/2.mkv']);
    assert.deepEqual(
      args.filter((arg) => arg.endsWith('.mkv')),
      ['/t/0.mkv', '/t/1.mkv', '/t/2.mkv'],
    );
    assert.equal(args.at(-1), '[0:v:0][1:v:0][2:v:0]hstack=inputs=3[out]');
  });
});
