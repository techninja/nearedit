import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clipBadges } from '#utils/timeline/badges.js';
import { creditBadge, creditGap } from './badge.js';
import { STOCK_COMMANDS } from './commands.js';

const CREDIT = {
  ...{ title: 'Foggy forest', creator: 'A. Person', provider: 'openverse' },
  ...{ license: 'cc-by-4.0', url: 'https://example.org/p/1' },
};

describe('the Credit badge', () => {
  it('shows on a clip that carries a credit, and says what the credit is', () => {
    const badge = creditBadge({ credit: CREDIT });
    assert.deepEqual([badge.id, badge.text, badge.tone], ['credit', 'Credit', 'on']);
    assert.equal(
      badge.title,
      'Credit: “Foggy forest” by A. Person — CC BY 4.0 — https://example.org/p/1',
    );
    assert.equal(creditBadge({}), null);
    assert.equal(creditBadge(null), null);
    assert.equal(
      creditBadge({ credit: { title: 'Old map', license: 'public-domain' } }).tone,
      'on',
    );
    const own = creditBadge({ credit: { title: 'Night train', license: 'Used with permission' } });
    assert.equal(own.tone, 'on', 'words of one’s own are not second-guessed');
  });

  it('warns for a credit that names nobody under a licence that wants a name', () => {
    const badge = creditBadge({ credit: { license: 'cc-by-4.0', url: 'https://example.org/x' } });
    assert.deepEqual([badge.text, badge.tone], ['Credit !', 'warn']);
    assert.match(badge.title, /names neither a title nor a creator, and CC BY 4\.0 asks for them/);
    assert.match(badge.title, /Inspector ▸ Credit/);
    assert.equal(creditGap({ title: 'Untitled', license: 'cc-by-4.0' }), '', 'a title is enough');
    assert.equal(creditGap({ license: 'cc0-1.0', url: 'https://example.org/x' }), '');
  });

  it('warns for a clip whose file asks for a credit when the clip carries none', () => {
    const source = { title: 'Perth at night', license: 'cc-by-2.0' };
    const badge = creditBadge({ sourceFile: '/p/stock/a.jpg' }, source);
    assert.equal(badge.tone, 'warn');
    assert.match(badge.title, /“Perth at night” is under CC BY 2\.0, which asks for a credit/);
    assert.equal(creditBadge({ sourceFile: '/p/a.jpg' }, { license: 'cc0-1.0' }), null);
    assert.equal(creditBadge({ sourceFile: '/p/a.jpg' }, null), null);
  });

  it('is registered with the timeline, and comes with the command', () => {
    const badges = clipBadges({ clipId: 'c1', credit: CREDIT }, {});
    assert.ok(badges.some((badge) => badge.id === 'credit'));
    assert.deepEqual(
      clipBadges({ clipId: 'c2' }, {}).filter((b) => b.id === 'credit'),
      [],
    );
    const [find] = STOCK_COMMANDS;
    assert.deepEqual([find.id, find.label, find.group], ['stock.find', 'Find pictures…', 'Insert']);
    assert.deepEqual(find.keys, ['Alt+I']);
  });
});
