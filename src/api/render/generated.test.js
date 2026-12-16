/**
 * The warnings of a render for generated clips: a clip that still shows
 * its stand-in card, or a take of an earlier description, renders as it
 * is — and the job, the plan and the result say so.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cardFor, madeFor } from '#utils/generate/testkit.js';
import {
  attachTake,
  createEdl,
  insertGenerated,
  newClipIds,
  toggleTrackMute,
  updateGenerate,
} from '#utils/edl/index.js';
import { generatedWarnings } from './generated.js';
import { prepareRender } from './prepare.js';

const FOREST = { kind: 'image', prompt: 'a foggy pine forest at dawn', seed: 1 };
const DESERT = { kind: 'image', prompt: 'a desert at noon', seed: 2 };
const CARD =
  '“a foggy pine forest at dawn” is still a stand-in: nothing was generated for it yet — its card is rendered';
const STALE =
  '“a canyon” is out of date: its take was made from an earlier description — it is rendered as it is';

describe('render warnings for generated clips', () => {
  let dir;
  let picture;
  /** A timeline with a stand-in, a ready take and an out-of-date one, all playing `picture`. */
  const timeline = () => {
    const at = (/** @type {any} */ made) => ({ ...made, file: picture });
    let edl = createEdl({ resolution: '320x180' });
    edl = insertGenerated(edl, FOREST, { time: 4, duration: 2, take: at(cardFor(FOREST)) });
    edl = insertGenerated(edl, DESERT, { time: 0, duration: 2, take: at(madeFor(DESERT)) });
    const before = edl;
    edl = insertGenerated(edl, { ...DESERT, seed: 3 }, { time: 2, duration: 2 });
    const [id] = newClipIds(before, edl);
    edl = attachTake(edl, at(madeFor({ ...DESERT, seed: 3 })));
    return { edl: updateGenerate(edl, id, { prompt: 'a canyon' }), id };
  };

  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'nearedit-generated-'));
    picture = join(dir, 'take.png');
    const source = ['-f', 'lavfi', '-i', 'color=c=gray:s=320x180', '-frames:v', '1'];
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...source, picture]);
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('names the clips that are stand-ins or out of date, in timeline order', () => {
    const { edl, id } = timeline();
    assert.deepEqual(generatedWarnings(edl), [STALE, CARD]);
    const made = attachTake(edl, {
      ...madeFor({ ...DESERT, seed: 3, prompt: 'a canyon' }),
      file: picture,
    });
    assert.deepEqual(generatedWarnings(made), [CARD]);
    assert.deepEqual(generatedWarnings(updateGenerate(made, id, { prompt: 'a canyon' })), [CARD]);
    assert.deepEqual(generatedWarnings(createEdl()), []);
  });

  it('says nothing about a clip that is not seen, and once for a clip cut in two', () => {
    const { edl } = timeline();
    const muted = toggleTrackMute(edl, edl.tracks[0].trackId);
    assert.deepEqual(generatedWarnings(muted), []);
    const twice = insertGenerated(edl, FOREST, {
      time: 8,
      duration: 1,
      take: { ...cardFor(FOREST), file: picture },
    });
    assert.deepEqual(generatedWarnings(twice), [STALE, CARD]);
  });

  it('reaches the render through its preparation: the clips render as they are', async () => {
    const { edl } = timeline();
    const prepared = await prepareRender(edl);
    assert.deepEqual(prepared.warnings, [STALE, CARD]);
    assert.ok(prepared.probes[picture], 'the stand-in is footage like any other');
  });
});
