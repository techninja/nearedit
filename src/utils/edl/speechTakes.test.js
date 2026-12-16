import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachTake,
  chooseTake,
  generateNeeds,
  generateState,
  insertSpeech,
  isSpeechClip,
  newClipIds,
  normalizeEdl,
  speechRun,
  updateGenerate,
  validateEdl,
} from './index.js';
import { PARAGRAPHS, SCRIPT, narrated, spans, spoken, timeline } from './speechFixture.js';
import { assertValid, clipOf, deepFreeze, testClip, testEdl } from './testkit.js';

describe('narration and its takes', () => {
  it('takes the length of what was said, and keeps what follows it end to end', () => {
    const { edl, ids } = narrated();
    const before = spans(edl, ids);
    const first = clipOf(edl, ids[0]);
    const longer = assertValid(attachTake(edl, spoken(first, 4)));
    const grown = 120 - (before[0][1] - before[0][0]);
    assert.deepEqual(spans(longer, ids), [
      [0, 120],
      [before[1][0] + grown, before[1][1] + grown],
      [before[2][0] + grown, before[2][1] + grown],
    ]);
    assert.deepEqual(
      [clipOf(longer, 'film').timelineStart, clipOf(longer, 'sound').timelineEnd],
      [0, 20],
    );
    assert.equal(generateState(clipOf(longer, ids[0])), 'ready');
    assert.deepEqual(clipOf(longer, ids[0]).credit, {
      ...{ title: 'AI-generated voice', creator: 'Test Diffusion 1', provider: 'generated' },
      license: 'OpenRAIL',
    });
    // A shorter take closes up the same way; the middle one moves only what follows it.
    const shorter = assertValid(attachTake(longer, spoken(clipOf(longer, ids[1]), 2)));
    const [, second, third] = spans(shorter, ids);
    assert.deepEqual([second, third[0]], [[120, 180], 180]);
    assert.equal(third[1] - third[0], before[2][1] - before[2][0], 'the third keeps its length');
  });

  it('moves every track when asked to ripple, and nothing but itself with run: false', () => {
    const { edl, ids } = narrated({ time: 2 });
    const film = deepFreeze(
      insertSpeech(testEdl({ v1: [testClip('late', 10, 14)], a1: [], a2: [] }), SCRIPT, {
        time: 2,
      }),
    );
    const [first] = film.tracks.flatMap((track) => track.clips).filter(isSpeechClip);
    const rippled = assertValid(attachTake(film, spoken(first, 6), { ripple: true }));
    const moved = 6 - (first.timelineEnd - first.timelineStart);
    assert.ok(Math.abs(clipOf(rippled, 'late').timelineStart - 10 - moved) < 1e-6);
    const stays = assertValid(attachTake(film, spoken(first, 6)));
    assert.equal(clipOf(stays, 'late').timelineStart, 10, 'without ripple the other tracks stay');
    // run: false — the next paragraph stays where it was, and gives way.
    const alone = assertValid(attachTake(edl, spoken(clipOf(edl, ids[0]), 6), { run: false }));
    assert.equal(clipOf(alone, ids[2]).timelineStart, clipOf(edl, ids[2]).timelineStart);
    assert.equal(clipOf(alone, ids[0]).timelineEnd, 8);
  });

  it('counts as a run only the speech that follows closely on the same track', () => {
    const before = timeline();
    let edl = insertSpeech(before, 'One. Is said.\n\nTwo is said.', { trackId: 'a2', time: 0 });
    const [one, two] = newClipIds(before, edl);
    const mid = edl;
    edl = insertSpeech(edl, 'Far away.', { trackId: 'a2', time: 12 });
    const [far] = newClipIds(mid, edl);
    const track = () => edl.tracks.find((each) => each.trackId === 'a2');
    assert.deepEqual(speechRun(track(), clipOf(edl, one)), [two]);
    assert.deepEqual(speechRun(track(), clipOf(edl, two)), []);
    assert.deepEqual(
      speechRun(
        edl.tracks.find((each) => each.trackId === 'a1'),
        clipOf(edl, 'sound'),
      ),
      [],
    );
    const grown = assertValid(attachTake(edl, spoken(clipOf(edl, one), 5)));
    assert.equal(clipOf(grown, far).timelineStart, 12, 'narration placed apart stays where it is');
    assert.equal(clipOf(grown, two).timelineStart, 5);
  });

  it('makes one paragraph out of date when its text changes — and only that one', () => {
    const { edl: placed, ids } = narrated();
    let edl = placed;
    for (const id of ids) edl = attachTake(edl, spoken(clipOf(edl, id), 3));
    assert.deepEqual(
      ids.map((id) => generateState(clipOf(edl, id))),
      ['ready', 'ready', 'ready'],
    );
    const text = 'A timeline is a promise about time, and a clip keeps it.';
    const changed = deepFreeze(assertValid(updateGenerate(edl, ids[1], { text })));
    assert.deepEqual(
      ids.map((id) => generateState(clipOf(changed, id))),
      ['ready', 'stale', 'ready'],
    );
    assert.equal(clipOf(changed, ids[0]), clipOf(edl, ids[0]), 'the others are the same objects');
    assert.equal(clipOf(changed, ids[2]), clipOf(edl, ids[2]));
    const stale = clipOf(changed, ids[1]);
    assert.deepEqual(
      [stale.sourceFile, stale.label, stale.timelineEnd],
      [clipOf(edl, ids[1]).sourceFile, 'A timeline is a promise about time, and', 6],
      'the old take keeps playing; the label follows the text',
    );
    assert.deepEqual(
      generateNeeds(changed).map((need) => [need.clipId, need.state, need.generate.text]),
      [[ids[1], 'stale', text]],
    );
    // The new take: two kept, the new one plays, the run follows its length.
    const redone = assertValid(attachTake(changed, spoken(stale, 4.5)));
    assert.deepEqual(
      [generateState(clipOf(redone, ids[1])), clipOf(redone, ids[1]).generate.takes.length],
      ['ready', 2],
    );
    assert.deepEqual(spans(redone, ids), [
      [0, 90],
      [90, 225],
      [225, 315],
    ]);
    // Back to the first take: the description stays, the length follows again.
    const back = assertValid(chooseTake(redone, ids[1], 0));
    assert.deepEqual(spans(back, ids)[2], [180, 270]);
    assert.equal(generateState(clipOf(back, ids[1])), 'stale');
    // The old sentence again: its take is found and plays — with its length, and the run follows.
    const undone = assertValid(updateGenerate(redone, ids[1], { text: PARAGRAPHS[1] }));
    assert.deepEqual(
      [generateState(clipOf(undone, ids[1])), clipOf(undone, ids[1]).generate.take],
      ['ready', 0],
    );
    assert.deepEqual(spans(undone, ids), [
      [0, 90],
      [90, 180],
      [180, 270],
    ]);
    // Another voice or speed is another description as well.
    assert.equal(
      generateState(clipOf(updateGenerate(edl, ids[0], { voice: 'bm_george' }), ids[0])),
      'stale',
    );
    assert.equal(
      generateState(clipOf(updateGenerate(edl, ids[0], { speed: 1.25 }), ids[0])),
      'stale',
    );
    assert.equal(updateGenerate(edl, ids[0], { speed: 1 }), edl, 'the same value changes nothing');
  });

  it('is a valid document at every step, and survives being written and read', () => {
    const { edl, ids } = narrated();
    const made = attachTake(edl, spoken(clipOf(edl, ids[0]), 3.508));
    assert.deepEqual(validateEdl(made), { valid: true, problems: [] });
    const read = JSON.parse(JSON.stringify(made));
    assert.deepEqual(validateEdl(read), { valid: true, problems: [] });
    assert.deepEqual(normalizeEdl(read), read, 'reading it changes nothing');
  });
});
