import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ccKindsOffered,
  ccLicenseId,
  licenseFacts,
  licenseFromUrl,
  mayOffer,
  readOffer,
} from './index.js';

const asks = (id) => {
  const { attribution, shareAlike, nonCommercial, noDerivatives } = licenseFacts(id);
  return [attribution, shareAlike, nonCommercial, noDerivatives].map(Number).join('');
};

describe('licences: what each asks for', () => {
  it('reads every Creative Commons licence from its id', () => {
    assert.deepEqual(
      ['by', 'by-sa', 'by-nc', 'by-nd', 'by-nc-sa', 'by-nc-nd'].map((kind) =>
        asks(`cc-${kind}-4.0`),
      ),
      ['1000', '1100', '1010', '1001', '1110', '1011'],
    );
    assert.deepEqual(licenseFacts('cc-by-sa-3.0-de'), {
      ...{ id: 'cc-by-sa-3.0-de', known: true, note: '', name: 'CC BY-SA 3.0 DE' },
      url: 'https://creativecommons.org/licenses/by-sa/3.0/de/',
      ...{ attribution: true, shareAlike: true, nonCommercial: false, noDerivatives: false },
    });
    assert.equal(licenseFacts('CC-BY-4.0 ').name, 'CC BY 4.0');
    assert.equal(licenseFacts('cc-by-2.5').url, 'https://creativecommons.org/licenses/by/2.5/');
  });

  it('knows the public domain and the terms of the providers', () => {
    assert.deepEqual(['cc0-1.0', 'pdm-1.0', 'public-domain'].map(asks), ['0000', '0000', '0000']);
    assert.deepEqual(['unsplash', 'pexels', 'nasa'].map(asks), ['1000', '1000', '1000']);
    assert.equal(licenseFacts('cc0-1.0').name, 'CC0 1.0');
    assert.equal(licenseFacts('pdm-1.0').url, 'https://creativecommons.org/publicdomain/mark/1.0/');
    assert.equal(licenseFacts('public-domain').name, 'Public domain');
    assert.match(licenseFacts('unsplash').note, /terms of the Unsplash API/);
    assert.match(licenseFacts('nasa').note, /endorses/);
    for (const id of ['unsplash', 'pexels', 'nasa']) assert.match(licenseFacts(id).url, /^https:/);
  });

  it('treats anything else as asking for everything', () => {
    for (const id of [
      'gfdl',
      'sampling+',
      'cc-by-9.9',
      'cc-sa-1.0',
      'All rights reserved',
      '',
      null,
      7,
      {},
    ]) {
      const facts = licenseFacts(id);
      assert.equal(facts.known, false, String(id));
      assert.deepEqual(
        [facts.attribution, facts.shareAlike, facts.nonCommercial, facts.noDerivatives],
        [true, true, true, true],
      );
      assert.match(facts.note, /does not know this licence/);
    }
    assert.equal(licenseFacts('gfdl').name, 'gfdl');
    assert.equal(licenseFacts('').name, 'Unknown licence');
    // Names that are properties of every object are not licences.
    assert.equal(licenseFacts('constructor').known, false);
    assert.equal(licenseFacts('__proto__').known, false);
  });

  it('builds ids from what providers give', () => {
    assert.equal(ccLicenseId('by-sa', '2.0'), 'cc-by-sa-2.0');
    assert.equal(ccLicenseId('BY', undefined), 'cc-by-4.0');
    assert.equal(ccLicenseId('by', '3.0', 'DE'), 'cc-by-3.0-de');
    assert.equal(
      licenseFromUrl('https://creativecommons.org/licenses/by-sa/3.0/de/'),
      'cc-by-sa-3.0-de',
    );
    assert.equal(licenseFromUrl('http://creativecommons.org/licenses/by/4.0'), 'cc-by-4.0');
    assert.equal(
      licenseFromUrl('http://creativecommons.org/publicdomain/zero/1.0/deed.en'),
      'cc0-1.0',
    );
    assert.equal(licenseFromUrl('https://creativecommons.org/publicdomain/mark/1.0/'), 'pdm-1.0');
    assert.equal(licenseFromUrl('https://creativecommons.org/licenses/sampling+/1.0/'), '');
    assert.equal(licenseFromUrl('https://example.org/licenses/by/4.0/'), '');
    assert.equal(licenseFromUrl(undefined), '');
  });
});

describe('licences: what a search offers', () => {
  const offered = (offer) =>
    [
      ...['cc0-1.0', 'pdm-1.0', 'public-domain', 'cc-by-4.0', 'unsplash', 'pexels', 'nasa'],
      ...['cc-by-sa-4.0', 'cc-by-nc-4.0', 'cc-by-nc-sa-4.0', 'cc-by-nd-4.0', 'cc-by-nc-nd-4.0'],
      ...['gfdl', 'unknown', ''],
    ].filter((id) => mayOffer(id, offer));

  it('offers by default only what may be edited and may earn money', () => {
    const free = ['cc0-1.0', 'pdm-1.0', 'public-domain', 'cc-by-4.0', 'unsplash', 'pexels', 'nasa'];
    assert.deepEqual(offered(), free);
    assert.deepEqual(offered({ shareAlike: true }), [...free, 'cc-by-sa-4.0']);
    assert.deepEqual(offered({ nonCommercial: true }), [...free, 'cc-by-nc-4.0']);
  });

  it('never offers a work that may not be changed, nor a licence it cannot read', () => {
    const all = offered({ shareAlike: true, nonCommercial: true });
    assert.equal(all.length, 10);
    assert.ok(!all.some((id) => /-nd-|gfdl|unknown/.test(id) || id === ''));
  });

  it('reads the switches of a search and names the kinds a provider is asked for', () => {
    assert.deepEqual(readOffer(undefined), { shareAlike: false, nonCommercial: false });
    assert.deepEqual(readOffer('sa'), { shareAlike: true, nonCommercial: false });
    assert.deepEqual(readOffer('NC, sa'), { shareAlike: true, nonCommercial: true });
    assert.deepEqual(readOffer('share-alike non-commercial'), {
      shareAlike: true,
      nonCommercial: true,
    });
    assert.deepEqual(readOffer(['sa']), { shareAlike: false, nonCommercial: false });
    assert.deepEqual(readOffer('nd,all'), { shareAlike: false, nonCommercial: false });
    assert.deepEqual(ccKindsOffered(), ['by']);
    assert.deepEqual(ccKindsOffered({ shareAlike: true }), ['by', 'by-sa']);
    assert.deepEqual(ccKindsOffered(readOffer('sa,nc')), ['by', 'by-sa', 'by-nc', 'by-nc-sa']);
  });
});
