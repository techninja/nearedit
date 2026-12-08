import { fixture, expect, oneEvent } from '@open-wc/testing';
import { testClip, testEdl } from '#utils/edl/testkit.js';
import { loadDoc } from '#utils/editor/session.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-credits-option.js';

const BY = { title: 'Foggy forest', creator: 'A. Person', license: 'cc-by-4.0' };
const SA = { title: 'Harbour', creator: 'Lin', license: 'cc-by-sa-4.0' };
const doc = (...credits) =>
  testEdl({
    v1: credits.map((credit, i) => testClip(`c${i}`, i * 5, i * 5 + 5, credit ? { credit } : {})),
  });
const mount = async (edl, credits = '') => {
  loadDoc(edl);
  const el = await fixture(`<stock-credits-option credits="${credits}"></stock-credits-option>`);
  await settle(40);
  return el;
};
const file = (el) => el.querySelector('input[name="creditsFile"]');
const format = (el, value) => el.querySelector(`input[name="creditsFormat"][value="${value}"]`);

describe('stock-credits-option', () => {
  beforeEach(() => localStorage.removeItem('nearedit_stock'));

  it('states which licences require attribution, and offers the file as txt or md', async () => {
    const el = await mount(doc(BY, SA, { title: 'Old map', license: 'public-domain' }), 'txt');
    expect(file(el).checked).to.equal(true);
    expect(format(el, 'txt').checked).to.equal(true);
    expect(format(el, 'md').disabled).to.equal(false);
    const lines = [...el.querySelectorAll('.stock-credits-statement li')].map(
      (li) => li.textContent,
    );
    expect(lines[0]).to.equal(
      '2 sources must be credited: Foggy forest, Harbour. The credits file or the credits card gives the credit.',
    );
    expect(lines[1]).to.contain('Share alike (Harbour)');
    expect(lines.length).to.equal(2);
  });

  it('reports the choice: off, on in the format used last, another format', async () => {
    const el = await mount(doc(BY), 'txt');
    setTimeout(() => {
      format(el, 'md').checked = true;
      format(el, 'md').dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect((await oneEvent(el, 'fieldchange')).detail).to.deep.equal({
      key: 'credits',
      value: 'md',
    });
    setTimeout(() => {
      file(el).checked = false;
      file(el).dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect((await oneEvent(el, 'fieldchange')).detail).to.deep.equal({ key: 'credits', value: '' });
    el.credits = '';
    await settle(40);
    expect(file(el).checked).to.equal(false);
    expect(format(el, 'txt').disabled).to.equal(true);
    expect(el.querySelector('.stock-credits-statement')).to.exist;
    localStorage.setItem('nearedit_stock', JSON.stringify({ creditsFormat: 'md' }));
    setTimeout(() => {
      file(el).checked = true;
      file(el).dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect((await oneEvent(el, 'fieldchange')).detail.value).to.equal('md');
  });

  it('shows the choice without offering it when nothing is owed', async () => {
    const el = await mount(doc(null), 'txt');
    expect(file(el).disabled).to.equal(true);
    expect(file(el).checked).to.equal(false);
    expect(el.textContent).to.contain('No clip on the timeline carries a credit');
    expect(el.querySelector('.stock-credits-statement')).to.equal(null);
  });
});
