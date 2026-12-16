import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createClip, createEdl, createTrack } from '#utils/edl/factory.js';
import {
  cardLine,
  creditLine,
  credits,
  creditsName,
  creditsStatement,
  creditsText,
} from './index.js';

const FOREST = {
  ...{ title: 'Foggy forest', creator: 'A. Person', creatorUrl: 'https://example.org/a' },
  ...{ provider: 'openverse', license: 'cc-by-4.0' },
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  url: 'https://www.flickr.com/photos/a/1',
};
const HARBOUR = {
  ...{ title: 'Harbour at dusk', creator: 'Lin Okafor', provider: 'wikimedia' },
  ...{ license: 'cc-by-sa-4.0', url: 'https://commons.wikimedia.org/wiki/File:Harbour.jpg' },
};
const EARTH = {
  ...{ title: 'Earthrise', creator: 'NASA/Bill Anders', provider: 'nasa', license: 'nasa' },
  url: 'https://images.nasa.gov/details/as08-14-2383',
};
const COFFEE = {
  ...{ title: 'A man drinking a coffee.', creator: 'Jeff Sheldon', provider: 'unsplash' },
  creatorUrl: 'https://unsplash.com/@ugmonk?utm_source=nearedit&utm_medium=referral',
  ...{ license: 'unsplash', licenseUrl: 'https://unsplash.com/license' },
  url: 'https://unsplash.com/photos/eOLpJytrbsQ?utm_source=nearedit&utm_medium=referral',
};
const ROCKS = {
  ...{ title: 'Brown Rocks', creator: 'Joey Farina', provider: 'pexels', license: 'pexels' },
  url: 'https://www.pexels.com/photo/brown-rocks-2014422/',
};
const MAP = { title: 'Old map of the coast', license: 'public-domain' };
const SONG = { title: 'Night train', creator: 'The Band', license: 'Used with permission' };

const clip = (id, start, credit, more = {}) =>
  createClip({
    clipId: id,
    timelineStart: start,
    timelineEnd: start + 2,
    ...(credit && { credit }),
    ...more,
  });
const doc = (video, audio = [], more = {}) =>
  createEdl({
    tracks: [
      createTrack('video', { trackId: 'v1', clips: video, ...more }),
      createTrack('audio', { trackId: 'a1', clips: audio }),
    ],
  });

describe('credits(edl)', () => {
  it('lists each source once, in the order of first appearance, with its clips', () => {
    const edl = doc(
      [clip('c1', 4, HARBOUR), clip('c2', 0, FOREST), clip('c3', 8, FOREST), clip('c4', 12, null)],
      [clip('c5', 2, SONG)],
    );
    const list = credits(edl);
    assert.deepEqual(
      list.map((entry) => [entry.title, entry.clips, entry.start]),
      [
        ['Foggy forest', ['c2', 'c3'], 0],
        ['Night train', ['c5'], 2],
        ['Harbour at dusk', ['c1'], 4],
      ],
    );
    const [forest, song, harbour] = list;
    assert.deepEqual(
      [forest.required, forest.licenseName, forest.shareAlike, forest.known],
      [true, 'CC BY 4.0', false, true],
    );
    assert.deepEqual([harbour.licenseName, harbour.shareAlike], ['CC BY-SA 4.0', true]);
    // Words of one's own are not a licence NearEdit can read: the credit counts as owed.
    assert.deepEqual(
      [song.required, song.known, song.licenseName],
      [true, false, 'Used with permission'],
    );
    assert.equal(forest.key, 'https://www.flickr.com/photos/a/1');
    assert.equal(forest.creatorUrl, 'https://example.org/a');
  });

  it('says that the public domain demands no credit, and that an unnamed licence does', () => {
    const [map, bare] = credits(doc([clip('c1', 0, MAP), clip('c2', 2, { title: 'A photo' })]));
    assert.deepEqual([map.required, map.licenseName], [false, 'Public domain']);
    assert.deepEqual([bare.required, bare.licenseName, bare.known], [true, '', false]);
  });

  it('counts only what is seen or heard, and only what a range shows', () => {
    const video = [clip('c1', 0, FOREST), clip('c2', 4, EARTH)];
    assert.equal(credits(doc(video, [], { muted: true })).length, 0);
    const solo = createEdl({
      tracks: [
        createTrack('video', { trackId: 'v1', clips: [clip('c1', 0, FOREST)], solo: true }),
        createTrack('video', { trackId: 'v2', clips: [clip('c2', 0, EARTH)] }),
        createTrack('audio', { trackId: 'a1' }),
      ],
    });
    assert.deepEqual(
      credits(solo).map((entry) => entry.title),
      ['Foggy forest'],
    );
    assert.deepEqual(
      credits(doc(video), { range: { start: 2, end: 5 } }).map((entry) => entry.title),
      ['Earthrise'],
    );
    assert.deepEqual(credits(doc(video), { range: { start: 2, end: 4 } }), []);
  });

  it('survives a document that is not one', () => {
    for (const bad of [null, undefined, {}, { tracks: 'x' }, { tracks: [null, { clips: 'x' }] }]) {
      assert.deepEqual(credits(bad), []);
    }
    const junk = doc([clip('c1', 0, { title: '' }), clip('c2', 2, 'text')]);
    assert.deepEqual(credits(junk), []);
  });
});

describe('credits as text', () => {
  it('writes title, creator, licence and source — the Creative Commons form', () => {
    assert.equal(
      creditLine(FOREST),
      '“Foggy forest” by A. Person — CC BY 4.0 — https://www.flickr.com/photos/a/1',
    );
    assert.equal(
      creditLine(FOREST, { format: 'md' }),
      '“[Foggy forest](https://www.flickr.com/photos/a/1)” by [A. Person](https://example.org/a) — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)',
    );
    assert.equal(
      creditLine(HARBOUR, { format: 'md' }),
      '“[Harbour at dusk](https://commons.wikimedia.org/wiki/File:Harbour.jpg)” by Lin Okafor — [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)',
    );
  });

  it('credits Unsplash, Pexels and NASA the way each asks', () => {
    const referral = '?utm_source=nearedit&utm_medium=referral';
    assert.equal(
      creditLine(COFFEE),
      `Photo by Jeff Sheldon (https://unsplash.com/@ugmonk${referral}) on Unsplash (https://unsplash.com/${referral})`,
    );
    assert.equal(
      creditLine(COFFEE, { format: 'md' }),
      `Photo by [Jeff Sheldon](https://unsplash.com/@ugmonk${referral}) on [Unsplash](https://unsplash.com/${referral})`,
    );
    assert.equal(
      creditLine(ROCKS),
      'Photo by Joey Farina on Pexels — https://www.pexels.com/photo/brown-rocks-2014422/',
    );
    assert.equal(
      creditLine(ROCKS, { format: 'md' }),
      '[Photo by Joey Farina on Pexels](https://www.pexels.com/photo/brown-rocks-2014422/)',
    );
    assert.equal(
      creditLine(EARTH),
      '“Earthrise” — Image: NASA/Bill Anders — https://images.nasa.gov/details/as08-14-2383',
    );
    assert.equal(creditLine({ license: 'nasa' }), 'Image: NASA');
  });

  it('still reads when parts are missing', () => {
    assert.equal(creditLine(MAP), '“Old map of the coast” — Public domain');
    assert.equal(creditLine(SONG), '“Night train” by The Band — Used with permission');
    assert.equal(
      creditLine({ creator: 'A. Person', license: 'cc0-1.0' }),
      'Work by A. Person — CC0 1.0',
    );
    assert.equal(creditLine({ url: 'https://x.example/1' }), 'Untitled work — https://x.example/1');
    assert.equal(
      creditLine({ url: 'https://x.example/1' }, { format: 'md' }),
      'Untitled work — <https://x.example/1>',
    );
    assert.equal(creditLine({ title: 'T' }), '“T”');
    assert.equal(
      creditLine({ creator: '', license: 'unsplash' }),
      'Photo by an unnamed photographer on Unsplash (https://unsplash.com/)',
    );
    assert.equal(
      creditLine({ title: 'a_b [c] *d*', url: 'https://x.example/(1)' }, { format: 'md' }),
      '“[a\\_b \\[c\\] \\*d\\*](https://x.example/%281%29)”',
    );
  });

  it('writes the credits of a timeline, with what Creative Commons asks to be said', () => {
    const edl = doc([
      clip('c1', 0, FOREST),
      clip('c2', 2, EARTH),
      clip('c3', 4, COFFEE),
      clip('c4', 6, MAP),
    ]);
    const text = creditsText(edl);
    assert.deepEqual(text.split('\n'), [
      'Credits',
      '',
      creditLine(FOREST),
      creditLine(EARTH),
      creditLine(COFFEE),
      creditLine(MAP),
      '',
      'Pictures may have been cropped, resized or moved over for this video.',
      '',
    ]);
    const md = creditsText(edl, { format: 'md', heading: 'Bildnachweise' });
    assert.ok(md.startsWith(`## Bildnachweise\n\n- ${creditLine(FOREST, { format: 'md' })}\n- `));
    assert.equal(
      creditsText(doc([clip('c1', 0, MAP)]), { heading: '' }),
      '“Old map of the coast” — Public domain\n',
    );
    assert.equal(creditsText(doc([clip('c1', 0, null)])), '');
    assert.equal(creditsText(credits(edl)), text);
    assert.equal(
      creditsText(edl, { range: { start: 6, end: 8 } }),
      `Credits\n\n${creditLine(MAP)}\n`,
    );
    assert.equal(creditsName('/renders/My Cut.mp4', 'txt'), '/renders/My Cut.credits.txt');
    assert.equal(creditsName('talk.v2.mp4', 'md'), 'talk.v2.credits.md');
  });

  it('gives an end card two short lines a credit, without web addresses', () => {
    assert.equal(cardLine(FOREST), '“Foggy forest” by A. Person\nCC BY 4.0 — flickr.com');
    assert.equal(cardLine(EARTH), '“Earthrise”\nImage: NASA/Bill Anders — images.nasa.gov');
    assert.equal(cardLine(COFFEE), 'Photo by Jeff Sheldon on Unsplash');
    assert.equal(cardLine(ROCKS), 'Photo by Joey Farina on Pexels');
    assert.equal(cardLine(MAP), '“Old map of the coast”\nPublic domain');
    assert.equal(cardLine(SONG), '“Night train” by The Band\nUsed with permission');
    const long = cardLine({ title: 'word '.repeat(40), creator: 'X' });
    assert.match(long, /^“(word ){13}word…” by X$/);
  });

  it('says in plain sentences what an export owes', () => {
    assert.deepEqual(creditsStatement([]), []);
    const lines = creditsStatement(
      credits(
        doc([
          clip('c1', 0, FOREST),
          clip('c2', 2, HARBOUR),
          clip('c3', 4, MAP),
          clip('c4', 6, SONG),
        ]),
      ),
    );
    assert.equal(
      lines[0],
      '3 sources must be credited: Foggy forest, Harbour at dusk, Night train. The credits file or the credits card gives the credit.',
    );
    assert.match(
      lines[1],
      /^Share alike \(Harbour at dusk\): the finished video has to be published under the same licence\.$/,
    );
    assert.match(lines[2], /^NearEdit cannot read the licence of: Night train\./);
    assert.equal(lines.length, 3);
    assert.deepEqual(creditsStatement(credits(doc([clip('c1', 0, MAP)]))), [
      '1 source can be credited; none of the licences demands it.',
    ]);
    const nc = creditsStatement(
      credits(doc([clip('c1', 0, { title: 'X', license: 'cc-by-nc-nd-4.0' })])),
    );
    assert.match(nc[1], /^Non-commercial \(X\)/);
    assert.match(nc[2], /^No derivatives \(X\)/);
  });

  it('says what a model made apart from the found sources', () => {
    const made = { title: 'AI-generated picture', creator: 'A Model 1.0', provider: 'generated' };
    const lines = creditsStatement(
      credits(doc([clip('c1', 0, MAP), clip('c2', 2, { ...made, license: 'Some Model Licence' })])),
    );
    assert.equal(lines[0], '1 source can be credited; none of the licences demands it.');
    assert.match(
      lines[1],
      /^Made by a model \(AI-generated picture — A Model 1\.0\): the credits say so\./,
    );
    assert.equal(lines.length, 2);
    const only = creditsStatement(credits(doc([clip('c1', 0, made)])));
    assert.equal(only.length, 1);
    assert.match(only[0], /^Made by a model/);
  });
});
