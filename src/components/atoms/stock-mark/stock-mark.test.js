import { fixture, expect } from '@open-wc/testing';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-mark.js';

const mount = async (license) => {
  const el = await fixture(`<stock-mark license="${license}"></stock-mark>`);
  await settle(20);
  return el.querySelector('.stock-mark');
};

describe('stock-mark', () => {
  it('names the licence shortly, in the tone of what it asks for', async () => {
    const by = await mount('cc-by-4.0');
    expect(by.textContent).to.equal('CC BY');
    expect(by.dataset.tone).to.equal('credit');
    const free = await mount('cc0-1.0');
    expect([free.textContent, free.dataset.tone]).to.deep.equal(['CC0', 'free']);
    const alike = await mount('cc-by-sa-4.0');
    expect([alike.textContent, alike.dataset.tone]).to.deep.equal(['CC BY-SA', 'care']);
  });

  it('says in a plain sentence what the licence asks for, and its full name to a reader', async () => {
    const mark = await mount('cc-by-nc-4.0');
    expect(mark.title).to.contain('CC BY-NC 4.0');
    expect(mark.title).to.contain('Asks for a credit');
    expect(mark.title).to.contain('may not be used to earn money');
    expect(mark.getAttribute('aria-label')).to.equal('Licence: CC BY-NC 4.0');
  });

  it('shows words of one’s own as they were written', async () => {
    const own = await mount('Used with permission');
    expect([own.textContent, own.dataset.tone]).to.deep.equal(['Used with permission', 'unknown']);
    expect(own.title).to.contain('not a licence NearEdit can read');
  });
});
