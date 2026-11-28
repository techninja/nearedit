import { fixture, expect, oneEvent } from '@open-wc/testing';
import { foundItem } from '#utils/stockUi/testkit.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-detail.js';

const mount = async (item, props = {}) => {
  const el = await fixture('<stock-detail style="display:block;width:280px"></stock-detail>');
  Object.assign(el, { item, ...props });
  await settle(30);
  return el;
};
const add = (el) => el.querySelector('.stock-detail-add');

describe('stock-detail', () => {
  it('says what the picture is, who made it, where it is from and what it owes', async () => {
    const el = await mount(foundItem('a', { license: 'cc-by-sa-4.0' }));
    expect(el.querySelector('.stock-detail-title').textContent.trim()).to.equal('Picture a');
    const facts = el.querySelector('.stock-detail-facts');
    expect(facts.textContent).to.contain('by').and.to.contain('4000 × 2667');
    const [creator, page] = facts.querySelectorAll('a');
    expect([creator.textContent, creator.getAttribute('href')]).to.deep.equal([
      ...['A. Person', 'https://example.org/a'],
    ]);
    expect(page.getAttribute('href')).to.equal('https://example.org/p/a');
    expect(page.target).to.equal('_blank');
    expect(page.rel).to.contain('noopener');
    const terms = el.querySelector('.stock-detail-terms');
    expect(terms.querySelector('.stock-mark').textContent).to.equal('CC BY-SA');
    expect(terms.textContent).to.contain('Asks for a credit');
    expect(terms.textContent).to.contain('published under the same licence');
    expect(terms.querySelector('a').getAttribute('href')).to.contain('licenses/by-sa/4.0');
  });

  it('folds open what a short panel folds away', async () => {
    const el = await mount(foundItem('f'));
    const more = el.querySelector('.stock-detail-more');
    expect(more.getAttribute('aria-expanded')).to.equal('false');
    more.click();
    await settle(30);
    expect(more.getAttribute('aria-expanded')).to.equal('true');
    expect(el.querySelector('.stock-detail').dataset.more).to.equal('yes');
  });

  it('asks for the picture with its one button', async () => {
    const el = await mount(foundItem('b'));
    expect(add(el).textContent.trim()).to.equal('Add');
    setTimeout(() => add(el).click());
    expect((await oneEvent(el, 'stock-pick')).detail).to.deep.equal({ key: 'openverse:b' });
  });

  it('shows progress while the picture is copied', async () => {
    const pick = { status: 'fetching', message: 'Copying the picture into the project…' };
    const el = await mount(foundItem('c'), { pick });
    expect(add(el).disabled).to.equal(true);
    const state = el.querySelector('.stock-detail-state');
    expect(state.dataset.state).to.equal('fetching');
    expect(state.querySelector('.progress-bar')).to.exist;
    expect(state.textContent).to.contain('can take a minute');
  });

  it('counts down when the provider asks to slow down — a note, not an error', async () => {
    const pick = {
      ...{ status: 'limited', retryAt: 20_000 },
      message: 'Openverse is limiting requests. Try again in 12 s.',
    };
    const el = await mount(foundItem('d'), { pick, now: 11_000 });
    const state = el.querySelector('.stock-detail-state');
    expect(state.dataset.state).to.equal('limited');
    expect(state.getAttribute('role')).to.equal('status');
    expect(state.classList.contains('error-message')).to.equal(false);
    expect(state.textContent).to.contain('Openverse is limiting requests. Try again in 9 s.');
    expect(add(el).disabled).to.equal(true);
    el.now = 20_500;
    await settle(30);
    expect(el.querySelector('.stock-detail-state').textContent).to.contain(
      'You can try again now.',
    );
    expect(add(el).disabled).to.equal(false);
  });

  it('says why a fetch failed and offers to try again; says where the picture went', async () => {
    const failed = {
      status: 'failed',
      message: 'What the provider sent cannot be read as a picture.',
    };
    const el = await mount(foundItem('e'), { pick: failed });
    const state = el.querySelector('.stock-detail-state');
    expect(state.getAttribute('role')).to.equal('alert');
    expect(state.textContent).to.contain('cannot be read as a picture');
    expect(add(el).textContent.trim()).to.equal('Try again');
    expect(add(el).disabled).to.equal(false);
    Object.assign(el, {
      pick: { status: 'done', message: 'On Video 2 at 00:00:10:00.' },
      present: true,
    });
    await settle(30);
    expect(el.querySelector('.stock-detail-state').textContent).to.contain('On Video 2');
    expect(el.querySelector('.stock-detail-here').textContent).to.equal('in the project');
    expect(add(el).textContent.trim()).to.equal('Add again');
  });
});
