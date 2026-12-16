import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { builtinKit, resolveKit } from '#utils/brand/index.js';
import { CREDITS_PER_CARD } from '#utils/brand/kits/creditsHead.js';
import {
  creditCards,
  credits,
  insertCredits,
  moveClips,
  newClipIds,
  setCredit,
  timelineDuration,
  updateElementSlots,
} from './index.js';
import { creditPages } from './creditsCard.js';
import { assertValid, deepFreeze, testClip, testEdl } from './testkit.js';

const kit = resolveKit(builtinKit('clean'));
const credit = (n) => ({
  ...{ title: `Picture ${n}`, creator: `Person ${n}`, license: 'cc-by-4.0' },
  url: `https://www.flickr.com/photos/x/${n}`,
});
/** A timeline of `count` credited stills, two seconds each. */
const doc = (count) =>
  deepFreeze(
    testEdl({
      v1: Array.from({ length: count }, (_, i) =>
        testClip(`p${i + 1}`, i * 2, i * 2 + 2, {
          sourceFile: `/m/p${i + 1}.jpg`,
          credit: credit(i + 1),
        }),
      ),
    }),
  );
const rows = (clip) =>
  Object.entries(clip.element.slots)
    .filter(([name, text]) => /^c\d+$/.test(name) && text)
    .map(([, text]) => text);

describe('insertCredits', () => {
  it('places one card after everything else, one credit a row', () => {
    const edl = doc(3);
    const carded = insertCredits(edl, kit);
    assertValid(carded);
    const cards = creditCards(carded);
    assert.equal(cards.length, 1);
    const [{ clip, track }] = cards;
    assert.deepEqual(newClipIds(edl, carded), [clip.clipId]);
    assert.equal(track.type, 'video');
    assert.equal(clip.timelineStart, 6);
    assert.equal(clip.timelineEnd - clip.timelineStart, 6.1);
    assert.equal(timelineDuration(carded), 12.1);
    assert.deepEqual([clip.element.id, clip.element.kit.id], ['credits', 'clean']);
    assert.equal(clip.element.slots.title, 'Credits');
    assert.deepEqual(rows(clip), [
      '“Picture 1” by Person 1\nCC BY 4.0 — flickr.com',
      '“Picture 2” by Person 2\nCC BY 4.0 — flickr.com',
      '“Picture 3” by Person 3\nCC BY 4.0 — flickr.com',
    ]);
    // The card owes nothing itself: the list does not grow by being shown.
    assert.equal(clip.credit, undefined);
    assert.equal(credits(carded).length, 3);
  });

  it('shares fifteen credits evenly between three cards, one after the other', () => {
    const carded = insertCredits(doc(15), kit);
    assertValid(carded);
    const cards = creditCards(carded).map(({ clip }) => clip);
    assert.deepEqual(
      cards.map((clip) => rows(clip).length),
      [5, 5, 5],
    );
    assert.deepEqual(
      cards.map((clip) => [clip.timelineStart, clip.timelineEnd]),
      [
        [30, 38.5],
        [38.5, 47],
        [47, 55.5],
      ],
    );
    assert.match(rows(cards[2])[4], /^“Picture 15”/);
    assert.ok(cards.every((clip) => clip.element.slots.title === 'Credits'));
    assert.equal(CREDITS_PER_CARD, 6);
    assert.deepEqual(
      creditPages(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 6).map((page) => page.length),
      [4, 3],
    );
    assert.deepEqual(creditPages([], 6), []);
  });

  it('refreshes the card that is there, wherever it was moved and whatever was written on it', () => {
    const first = insertCredits(doc(3), kit, { note: 'Links in the description' });
    const [card] = creditCards(first);
    const titled = updateElementSlots(first, card.clip.clipId, { title: 'Bildnachweise' });
    const moved = moveClips(titled, [card.clip.clipId], { delta: 10 });
    assert.equal(insertCredits(moved, kit), moved, 'nothing to bring up to date');
    const changed = setCredit(moved, ['p2'], {
      ...credit(2),
      title: 'Renamed',
      creator: 'Someone else',
    });
    const fresh = insertCredits(changed, kit);
    assertValid(fresh);
    const [again] = creditCards(fresh);
    assert.equal(again.clip.clipId, card.clip.clipId);
    assert.equal(again.clip.timelineStart, 16);
    assert.deepEqual(
      [again.clip.element.slots.title, again.clip.element.slots.note],
      [...['Bildnachweise', 'Links in the description']],
    );
    assert.match(rows(again.clip)[1], /^“Renamed” by Someone else/);
    assert.equal(
      insertCredits(fresh, kit, { title: 'Credits' }).tracks[0].clips.at(-1).element.slots.title,
      'Credits',
    );
  });

  it('adds cards when there are more credits and takes them away when there are fewer', () => {
    const one = insertCredits(doc(4), kit);
    assert.equal(creditCards(one).length, 1);
    let more = one;
    for (let n = 5; n <= 9; n++) {
      const start = 100 + n * 2;
      const clip = testClip(`q${n}`, start, start + 2, {
        sourceFile: `/m/q${n}.jpg`,
        credit: credit(n),
      });
      more = {
        ...more,
        tracks: more.tracks.map((t, i) => (i ? t : { ...t, clips: [...t.clips, clip] })),
      };
    }
    const two = insertCredits(more, kit);
    assertValid(two);
    const cards = creditCards(two).map(({ clip }) => clip);
    assert.deepEqual(
      cards.map((clip) => rows(clip).length),
      [5, 4],
    );
    assert.equal(cards[1].timelineStart, cards[0].timelineEnd);
    const fewer = insertCredits(setCredit(two, ['q5', 'q6', 'q7', 'q8', 'q9'], null), kit);
    assertValid(fewer);
    assert.deepEqual(
      creditCards(fewer).map(({ clip }) => rows(clip).length),
      [4],
    );
    assert.deepEqual(rows(creditCards(fewer)[0].clip).length, 4);
  });

  it('takes the card away when nothing is owed any more, and adds none for nothing', () => {
    const bare = deepFreeze(testEdl({ v1: [testClip('f1', 0, 4)] }));
    assert.equal(insertCredits(bare, kit), bare);
    const carded = insertCredits(doc(2), kit);
    const cleared = insertCredits(setCredit(carded, ['p1', 'p2'], null), kit);
    assertValid(cleared);
    assert.deepEqual(creditCards(cleared), []);
    assert.equal(timelineDuration(cleared), 4);
  });

  it('works with every built-in kit and with a kit that inherits the card', () => {
    for (const id of ['bold', 'documentary', 'playful']) {
      const carded = insertCredits(doc(2), resolveKit(builtinKit(id)));
      assert.equal(creditCards(carded)[0].clip.element.kit.id, id);
    }
    const own = resolveKit([
      { id: 'acme', extends: 'builtin:bold', tokens: { color: { primary: '#00aa88' } } },
      builtinKit('bold'),
    ]);
    assert.equal(creditCards(insertCredits(doc(2), own))[0].clip.element.kit.id, 'acme');
    const without = { ...kit, elements: { ...kit.elements } };
    delete without.elements.credits;
    const edl = doc(2);
    assert.equal(insertCredits(edl, without), edl);
  });
});
