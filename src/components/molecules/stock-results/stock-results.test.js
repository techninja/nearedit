import { fixture, expect, oneEvent } from '@open-wc/testing';
import { loadStyles } from '#utils/media/testing/fakeServer.js';
import { foundItem } from '#utils/stockUi/testkit.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-results.js';

const ITEMS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => foundItem(id));

/** A grid 280 px wide — two tiles across — that follows what its tiles choose, as the panel does. */
async function mount(props = {}) {
  const el = await fixture('<stock-results style="display:block;width:280px"></stock-results>');
  Object.assign(el, { items: ITEMS, chosen: 'openverse:a', ...props });
  el.addEventListener('stock-choose', (event) => (el.chosen = event.detail.key));
  await settle(40);
  return el;
}
const tiles = (el) => [...el.querySelectorAll('.stock-tile')];
const press = (el, key) =>
  el
    .querySelector('.stock-results')
    .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

describe('stock-results', () => {
  before(() =>
    loadStyles([...['styles/tokens.css', 'styles/elements.css', 'styles/components-panels.css']]),
  );

  it('lays the pictures out as a list of options, two across in a 280 px panel', async () => {
    const el = await mount({
      present: ['openverse:b'],
      picks: { 'openverse:c': { status: 'fetching' } },
    });
    expect(el.querySelector('.stock-results').getAttribute('role')).to.equal('listbox');
    expect(tiles(el).length).to.equal(7);
    const tops = tiles(el).map((tile) => tile.offsetTop);
    expect(tops[0]).to.equal(tops[1]);
    expect(tops[2]).to.be.greaterThan(tops[1]);
    const [, second, third] = el.querySelectorAll('stock-tile');
    expect(second.present).to.equal(true);
    expect(third.state).to.equal('fetching');
    expect(tiles(el).filter((tile) => tile.tabIndex === 0).length).to.equal(1, 'one tab stop');
  });

  it('moves with the arrow keys by the rows as they lie, and jumps with Home and End', async () => {
    const el = await mount();
    tiles(el)[0].focus();
    press(el, 'ArrowRight');
    await settle(30);
    expect(el.chosen).to.equal('openverse:b');
    expect(document.activeElement).to.equal(tiles(el)[1]);
    press(el, 'ArrowDown');
    await settle(30);
    expect(el.chosen).to.equal('openverse:d');
    press(el, 'End');
    await settle(30);
    expect(el.chosen).to.equal('openverse:g');
    press(el, 'ArrowUp');
    await settle(30);
    expect(el.chosen).to.equal('openverse:e');
    press(el, 'Home');
    await settle(30);
    expect(el.chosen).to.equal('openverse:a');
  });

  it('picks the chosen picture on Enter, and leaves other keys to the editor', async () => {
    const el = await mount({ chosen: 'openverse:c' });
    setTimeout(() => press(el, 'Enter'));
    expect((await oneEvent(el, 'stock-pick')).detail).to.deep.equal({ key: 'openverse:c' });
    let heard = 0;
    const count = () => heard++;
    document.addEventListener('keydown', count);
    press(el, 'ArrowDown');
    press(el, 's');
    document.removeEventListener('keydown', count);
    expect(heard).to.equal(1, 'only the key that is not the grid’s went on');
  });
});
