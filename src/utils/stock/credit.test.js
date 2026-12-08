import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CREDIT_LIMITS,
  checkCredit,
  cleanCredit,
  cleanSource,
  cleanUrl,
  creditFromSource,
  creditKey,
  normalizeItem,
  sourceOfItem,
  stockName,
} from './index.js';

const FULL = {
  ...{ title: 'Foggy forest', creator: 'A. Person', creatorUrl: 'https://example.org/a' },
  ...{ provider: 'openverse', license: 'cc-by-4.0' },
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  url: 'https://www.flickr.com/photos/a/1',
};

describe('credit: reading one', () => {
  it('keeps a clean credit as the very object it is', () => {
    assert.equal(cleanCredit(FULL), FULL);
    const small = { title: 'A photo' };
    assert.equal(cleanCredit(small), small);
  });

  it('keeps only the parts that say something, in one order', () => {
    const messy = {
      url: FULL.url,
      junk: 1,
      creator: '  A.   Person\n',
      title: '',
      license: 'CC-BY-4.0',
    };
    assert.deepEqual(cleanCredit(messy), {
      ...{ creator: 'A. Person', license: 'cc-by-4.0', url: FULL.url },
    });
    assert.deepEqual(Object.keys(cleanCredit(messy)), ['creator', 'license', 'url']);
    assert.deepEqual(cleanCredit({ title: 7 }), { title: '7' });
    assert.deepEqual(cleanCredit({ title: 'T', license: 'Used with permission' }), {
      ...{ title: 'T', license: 'Used with permission' },
    });
  });

  it('is nothing without a title, a creator, a licence or a page', () => {
    for (const raw of [
      null,
      undefined,
      'text',
      7,
      [],
      {},
      { provider: 'openverse' },
      { title: '  ' },
    ]) {
      assert.equal(cleanCredit(raw), null, JSON.stringify(raw));
    }
    assert.equal(
      cleanCredit({ creatorUrl: 'https://example.org', licenseUrl: 'https://x.example' }),
      null,
    );
  });

  it('lets through nothing but text and web addresses', () => {
    const hostile = {
      title: `Fo\u0000rest‮ <b>x</b> ${'y'.repeat(1000)}`,
      creator: { toString: () => 'x' },
      url: 'javascript:alert(1)',
      creatorUrl: 'file:///etc/passwd',
      licenseUrl: 'https://ok.example/"onmouseover="x',
      license: ['cc-by-4.0'],
      __proto__: { title: 'inherited' },
    };
    const credit = cleanCredit(hostile);
    assert.deepEqual(Object.keys(credit), ['title']);
    assert.equal(credit.title.length, CREDIT_LIMITS.title);
    assert.doesNotMatch(credit.title, /[\u0000-\u001f‮]/);
    assert.equal(cleanCredit(Object.create({ title: 'inherited' })), null);
    for (const bad of [
      'data:text/html,x',
      '//host/x',
      'http://',
      'https://a b.example/',
      `https://x.example/${'p'.repeat(2100)}`,
    ]) {
      assert.equal(cleanUrl(bad), '', bad);
    }
    assert.equal(cleanUrl(' https://x.example/a?b=1#c '), 'https://x.example/a?b=1#c');
  });

  it('checks a credit for a document: absent, or exactly clean', () => {
    const problems = [];
    const report = (path, message) => problems.push(`${path}: ${message}`);
    checkCredit(undefined, 'c', report);
    checkCredit(FULL, 'c', report);
    assert.deepEqual(problems, []);
    for (const bad of [
      null,
      {},
      'x',
      { title: ' padded ' },
      { ...FULL, extra: 1 },
      { url: 'ftp://x' },
    ]) {
      checkCredit(bad, 'tracks[0].clips[1].credit', report);
    }
    assert.equal(problems.length, 6);
    assert.match(problems[0], /^tracks\[0\]\.clips\[1\]\.credit: must hold title, creator/);
  });

  it('gives the same key to the same work', () => {
    assert.equal(
      creditKey(FULL),
      creditKey({ ...FULL, title: 'Renamed', url: `${FULL.url}/#top` }),
    );
    assert.notEqual(
      creditKey(FULL),
      creditKey({ ...FULL, url: 'https://www.flickr.com/photos/a/2' }),
    );
    assert.equal(
      creditKey({ title: 'Song', creator: 'Band' }),
      creditKey({ creator: 'band', title: 'SONG' }),
    );
    assert.notEqual(creditKey({ title: 'Song' }), creditKey({ title: 'Song', license: 'cc0-1.0' }));
  });
});

describe('found items and sources', () => {
  const raw = {
    ...{ provider: 'Openverse', id: 'abc-123', title: ' Foggy  forest ', creator: null },
    ...{ creatorUrl: 'javascript:1', pageUrl: FULL.url, thumbUrl: 'https://t.example/1.jpg' },
    ...{ width: '4000', height: 2667.4, license: 'CC-BY-4.0', licenseUrl: FULL.licenseUrl },
  };

  it('brings every provider answer to one shape', () => {
    assert.deepEqual(normalizeItem(raw), {
      ...{
        provider: 'openverse',
        id: 'abc-123',
        title: 'Foggy forest',
        creator: '',
        creatorUrl: '',
      },
      ...{ pageUrl: FULL.url, thumbUrl: 'https://t.example/1.jpg', width: 4000, height: 2667 },
      ...{ license: 'cc-by-4.0', licenseUrl: FULL.licenseUrl },
    });
    assert.equal(normalizeItem({ ...raw, license: '' }).license, 'unknown');
    assert.deepEqual(
      [
        normalizeItem({ ...raw, width: -5 }).width,
        normalizeItem({ ...raw, height: 'tall' }).height,
      ],
      [0, 0],
    );
    for (const bad of [null, 'x', {}, { provider: 'nasa' }, { id: '1' }])
      assert.equal(normalizeItem(bad), null);
  });

  it('writes the source of an item, and a credit from the source', () => {
    const source = sourceOfItem(
      normalizeItem({ ...raw, creator: 'A. Person' }),
      new Date('2026-11-28T12:00:00Z'),
    );
    assert.deepEqual(source, {
      ...{ provider: 'openverse', id: 'abc-123', title: 'Foggy forest', creator: 'A. Person' },
      ...{ pageUrl: FULL.url, license: 'cc-by-4.0', licenseUrl: FULL.licenseUrl },
      fetchedAt: '2026-11-28T12:00:00.000Z',
    });
    assert.deepEqual(cleanSource(source), source);
    assert.deepEqual(creditFromSource(source), {
      ...{
        title: 'Foggy forest',
        creator: 'A. Person',
        provider: 'openverse',
        license: 'cc-by-4.0',
      },
      ...{ licenseUrl: FULL.licenseUrl, url: FULL.url },
    });
    assert.equal(creditFromSource(null), null);
    assert.equal(creditFromSource({ provider: 'nasa', id: '1' }), null);
    assert.equal(cleanSource({ provider: 'x', id: '1', fetchedAt: 'now' }), null);
    assert.deepEqual(cleanSource({ title: 'By hand', fetchedAt: 'not a date', junk: 1 }), {
      title: 'By hand',
    });
  });

  it('names the file of an item with nothing but safe characters', () => {
    assert.equal(stockName('openverse', '49dec960-1cc7'), 'openverse-49dec960-1cc7');
    assert.equal(stockName('nasa', 'PIA 18/20:7'), 'nasa-PIA_18_20_7');
    assert.equal(stockName('nasa', '../../etc/passwd'), 'nasa-etc_passwd');
    assert.equal(stockName('pexels', '.hidden'), 'pexels-hidden');
    assert.equal(stockName('nasa', '///'), '');
    assert.equal(stockName('', '1'), '');
    assert.ok(stockName('nasa', 'x'.repeat(500)).length <= 125);
  });
});
