import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { attachTake, deleteClips, generateNeeds, generateState } from '#utils/edl/index.js';
import { insertGenerated, removeTake, updateGenerate } from '#utils/edl/index.js';
import { FOREST, empty, placed } from '#utils/edl/generatedFixture.js';
import { findClip } from '#utils/edl/query.js';
import { newClipIds } from '#utils/edl/selection.js';
import { NOT_ATTACHED } from './flight.js';
import { createLifecycle } from './lifecycle.js';
import { fakeGenerator } from './testkit.js';

/**
 * A lifecycle over a document held here and a generator that answers on demand.
 * @param {{ attach?: boolean, doc?: any }} [opts] - `attach: false`: results are not taken
 */
function harness(opts = {}) {
  const first = placed();
  const state = { doc: opts.doc || first.edl, busy: false, available: true, reason: '' };
  const server = fakeGenerator();
  /** @type {Record<string, any>} */
  const notes = {};
  /** @type {any[]} */
  const announced = [];
  const attach = (/** @type {any} */ made) => {
    if (opts.attach !== false || made.standIn) state.doc = attachTake(state.doc, made);
  };
  const life = createLifecycle({
    needs: () => generateNeeds(state.doc),
    busy: () => state.busy,
    ...{ make: server.make, card: server.card, attach },
    restore: (need, made) => {
      const held = findClip(state.doc, need.clipId).clip.generate.takes;
      if (!held.some((/** @type {any} */ take) => take.key === made.key))
        attach({ ...made, clipId: '' });
    },
    available: async () => ({ available: state.available, reason: state.reason }),
    note: (clipId, job) => (job ? (notes[clipId] = job) : delete notes[clipId]),
    announce: (ended) => announced.push(ended),
    delay: 5,
  });
  /** Change the document as an edit would. @param {(doc: any) => any} op */
  const edit = (op) => {
    state.doc = op(state.doc);
    life.schedule();
  };
  const clip = (/** @type {string} */ id) => findClip(state.doc, id).clip;
  const stateOf = (/** @type {string} */ id) => generateState(clip(id));
  return { state, server, notes, announced, life, edit, clip, stateOf, id: first.id };
}

/** Wait until something is true. @param {() => boolean} test */
async function until(test, what = 'the condition') {
  for (let waited = 0; !test(); waited += 2) {
    if (waited > 3000) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}
const quiet = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

describe('the life of a generated clip', () => {
  it('draws the stand-in card by itself, and generates nothing by itself', async () => {
    const h = harness();
    assert.equal(h.clip(h.id).placeholder, true);
    h.life.schedule();
    await until(() => !h.clip(h.id).placeholder, 'the card');
    assert.equal(h.stateOf(h.id), 'standin');
    assert.equal(h.clip(h.id).generate.takes[0].standIn, true);
    await quiet();
    assert.equal(h.server.cards.length, 1, 'asked once');
    assert.equal(h.server.calls.length, 0, 'nothing is generated until somebody asks');
    assert.deepEqual(h.notes, {});
    h.life.stop();
  });

  it('redraws the card when the words change, once for each description', async () => {
    const h = harness();
    h.life.schedule();
    await until(() => h.server.cards.length === 1);
    await quiet();
    h.edit((doc) => updateGenerate(doc, h.id, { prompt: 'a lake at night' }));
    await until(() => h.server.cards.length === 2, 'the new card');
    await quiet();
    assert.equal(h.server.cards[1].generate.prompt, 'a lake at night');
    assert.equal(h.server.cards.length, 2);
    assert.equal(generateNeeds(h.state.doc)[0].card, false);
    h.life.stop();
  });

  it('generates when asked: progress, the take attached, the clip ready', async () => {
    const h = harness();
    assert.equal(h.life.generate([h.id]), 1);
    await until(() => h.server.calls.length === 1, 'the request');
    assert.equal(h.notes[h.id].status, 'starting');
    const [call] = h.server.calls;
    assert.equal(call.need.clipId, h.id);
    call.progress({ status: 'running', progress: 40, message: 'KSampler: 8 of 20', jobId: 'j1' });
    assert.deepEqual(
      [h.notes[h.id].status, h.notes[h.id].progress, h.notes[h.id].message],
      ['running', 40, 'KSampler: 8 of 20'],
    );
    assert.equal(h.life.idle(), false);
    call.finish();
    await until(() => h.stateOf(h.id) === 'ready', 'the take');
    await until(() => h.life.idle());
    assert.deepEqual(h.notes, {});
    assert.equal(h.announced.length, 1);
    assert.equal(h.announced[0].made.standIn, false);
    assert.equal(h.clip(h.id).credit.provider, 'generated');
    h.life.stop();
  });

  it('never starts two requests for one description', async () => {
    const before = empty();
    const one = insertGenerated(before, FOREST, { time: 5 });
    const two = insertGenerated(one, FOREST, { time: 12 });
    const [a, b] = newClipIds(before, two);
    const h = harness({ doc: two });
    assert.equal(h.life.generate(), 1, 'two clips, one description, one request');
    h.life.generate([a]);
    h.life.generate([b]);
    await until(() => h.server.calls.length === 1);
    await quiet();
    assert.equal(h.server.calls.length, 1);
    assert.equal(h.notes[a].status, 'starting');
    assert.equal(h.notes[b].status, 'starting');
    h.server.calls[0].finish();
    await until(() => h.stateOf(a) === 'ready' && h.stateOf(b) === 'ready', 'both clips');
    await until(() => h.life.idle());
    assert.deepEqual(h.notes, {});
    h.life.stop();
  });

  it('says why it failed, keeps saying it, and tries again when asked', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.server.calls[0].fail('“Checkpoint” (node 4): the model file is not installed there');
    await until(() => h.notes[h.id]?.status === 'error', 'the failure');
    assert.match(h.notes[h.id].message, /not installed/);
    assert.equal(h.announced[0].error, h.notes[h.id].message);
    assert.equal(h.stateOf(h.id), 'standin', 'the stand-in keeps playing');
    await quiet();
    assert.equal(h.server.calls.length, 1, 'not asked again by itself');
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 2, 'the retry');
    h.server.calls[1].finish();
    await until(() => h.stateOf(h.id) === 'ready');
    h.life.stop();
  });

  it('forgets a failure when the description changes', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.server.calls[0].fail('out of memory');
    await until(() => h.notes[h.id]?.status === 'error');
    h.edit((doc) => updateGenerate(doc, h.id, { seed: 99 }));
    await until(() => !h.notes[h.id], 'the note to go');
    h.life.stop();
  });

  it('cancels: the server is told, the clip keeps its stand-in', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.server.calls[0].progress({ status: 'running', progress: 60 });
    h.life.cancel(h.id);
    assert.equal(h.server.calls[0].signal.aborted, true);
    await until(() => h.notes[h.id]?.status === 'cancelled', 'the cancellation');
    assert.equal(h.notes[h.id].progress, 0);
    assert.equal(h.announced.length, 0, 'a cancellation is not news');
    assert.equal(h.stateOf(h.id), 'standin');
    h.life.stop();
  });

  it('says what is missing when nothing connected can make it', async () => {
    const h = harness();
    Object.assign(h.state, { available: false, reason: 'Set COMFYUI_URL' });
    h.life.generate([h.id]);
    await until(() => h.notes[h.id]?.status === 'unavailable', 'the answer');
    assert.equal(h.notes[h.id].message, 'Set COMFYUI_URL');
    assert.equal(h.server.calls.length, 0);
    h.life.stop();
  });

  it('keeps the work when the description changes meanwhile: the clip is out of date', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.edit((doc) => updateGenerate(doc, h.id, { prompt: 'a lake at night' }));
    await quiet();
    assert.equal(h.server.calls[0].signal.aborted, false, 'the generation goes on');
    h.server.calls[0].finish();
    await until(() => h.stateOf(h.id) === 'stale', 'the earlier take');
    assert.equal(h.clip(h.id).generate.takes.length, 1);
    await until(() => h.life.idle());
    assert.deepEqual(h.notes, {});
    h.life.stop();
  });

  it('leaves the earlier request when asked again with new words', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.edit((doc) => updateGenerate(doc, h.id, { prompt: 'a lake at night' }));
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 2, 'the new request');
    assert.equal(h.server.calls[0].signal.aborted, true, 'nobody waits for the first');
    assert.equal(h.notes[h.id].status, 'starting');
    h.server.calls[1].finish();
    await until(() => h.stateOf(h.id) === 'ready');
    assert.equal(h.clip(h.id).generate.prompt, 'a lake at night');
    h.life.stop();
  });

  it('cancels the request of a clip that was deleted', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.edit((doc) => deleteClips(doc, [h.id]));
    await until(() => h.server.calls[0].signal.aborted, 'the cancellation');
    await until(() => h.life.idle());
    assert.deepEqual(h.notes, {});
    h.life.stop();
  });

  it('keeps a second take beside the first', async () => {
    const h = harness();
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.server.calls[0].finish();
    await until(() => h.stateOf(h.id) === 'ready');
    h.edit((doc) => updateGenerate(doc, h.id, { seed: 777 }));
    assert.equal(h.stateOf(h.id), 'stale');
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 2);
    h.server.calls[1].finish();
    await until(() => h.stateOf(h.id) === 'ready', 'the second take');
    const { takes, take } = h.clip(h.id).generate;
    assert.deepEqual([takes.length, take, takes[1].seed], [2, 1, 777]);
    h.life.stop();
  });

  it('puts a take back on a clip an undo took it from, and not one a person removed', async () => {
    const h = harness();
    h.life.schedule();
    await until(() => h.stateOf(h.id) === 'standin' && !h.clip(h.id).placeholder);
    const carded = h.state.doc;
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.server.calls[0].finish();
    await until(() => h.stateOf(h.id) === 'ready');
    h.edit(() => carded); // undo, back past the moment the take arrived
    assert.equal(h.stateOf(h.id), 'standin');
    await until(() => h.stateOf(h.id) === 'ready', 'the take to come back');
    assert.equal(h.server.calls.length, 1, 'nothing was generated twice');
    const { key } = h.clip(h.id).generate.takes[0];
    h.life.forget(key);
    h.edit((doc) => removeTake(doc, h.id, 0));
    await quiet(40);
    assert.equal(h.stateOf(h.id), 'standin', 'a removed take stays removed');
    h.life.stop();
  });

  it('says so when a result is not taken, and waits while a drag is under way', async () => {
    const h = harness({ attach: false });
    h.state.busy = true;
    h.life.schedule();
    await quiet();
    assert.equal(h.server.cards.length, 0, 'nothing is looked at during a drag');
    h.state.busy = false;
    h.life.generate([h.id]);
    await until(() => h.server.calls.length === 1);
    h.server.calls[0].finish();
    await until(() => h.notes[h.id]?.status === 'error', 'the complaint');
    assert.equal(h.notes[h.id].message, NOT_ATTACHED);
    h.life.stop();
  });
});
