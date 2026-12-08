import { fixture, expect, oneEvent } from '@open-wc/testing';
import { MEDIA_DRAG_TYPE } from '#utils/media/library.js';
import { endStockDrag } from '#utils/stockUi/drag.js';
import { foundItem } from '#utils/stockUi/testkit.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-tile.js';

const mount = async (item, props = {}) => {
  const el = await fixture('<stock-tile style="display:block;width:130px"></stock-tile>');
  Object.assign(el, { item, ...props });
  await settle(30);
  return el;
};

describe('stock-tile', () => {
  it('shows the picture from the provider’s own address, who made it and its licence', async () => {
    const item = foundItem('a', { thumbUrl: 'https://images.example.org/t/a.jpg?ixid=1' });
    const el = await mount(item);
    const img = el.querySelector('img');
    expect(img.getAttribute('src')).to.equal('https://images.example.org/t/a.jpg?ixid=1');
    expect(img.getAttribute('referrerpolicy')).to.equal('no-referrer');
    expect(el.querySelector('.stock-tile-who').textContent).to.equal('by A. Person');
    expect(el.querySelector('stock-mark .stock-mark').textContent).to.equal('CC BY');
    const tile = el.querySelector('.stock-tile');
    expect(tile.getAttribute('role')).to.equal('option');
    expect(tile.getAttribute('aria-label')).to.equal('Picture a, by A. Person');
  });

  it('says so when nobody is named', async () => {
    const el = await mount(foundItem('b', { creator: '', title: '' }));
    expect(el.querySelector('.stock-tile-who').textContent).to.equal('creator not named');
    expect(el.querySelector('.stock-tile').title).to.contain('Untitled picture');
  });

  it('is chosen by a click or by focus, and picked by the plus or a double click', async () => {
    const el = await mount(foundItem('c'));
    const tile = el.querySelector('.stock-tile');
    setTimeout(() => tile.click());
    expect((await oneEvent(el, 'stock-choose')).detail).to.deep.equal({ key: 'openverse:c' });
    setTimeout(() => tile.dispatchEvent(new FocusEvent('focus')));
    expect((await oneEvent(el, 'stock-choose')).detail.key).to.equal('openverse:c');
    setTimeout(() => el.querySelector('.stock-tile-add').click());
    expect((await oneEvent(el, 'stock-pick')).detail).to.deep.equal({ key: 'openverse:c' });
    setTimeout(() => tile.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect((await oneEvent(el, 'stock-pick')).detail.key).to.equal('openverse:c');
  });

  it('shows that it is being copied, and that it is in the project', async () => {
    const el = await mount(foundItem('d'), { state: 'fetching', chosen: true });
    expect(el.querySelector('.stock-tile-busy .spinner')).to.exist;
    expect(el.querySelector('.stock-tile-add')).to.equal(null);
    expect(el.querySelector('.stock-tile').getAttribute('aria-selected')).to.equal('true');
    expect(el.querySelector('.stock-tile').tabIndex).to.equal(0);
    el.state = 'done';
    await settle(30);
    expect(el.querySelector('.stock-tile-here')).to.exist;
    expect(el.querySelector('.stock-tile-add')).to.exist;
    Object.assign(el, { state: '', present: true, chosen: false });
    await settle(30);
    expect(el.querySelector('.stock-tile-here').title).to.equal('In the project');
    expect(el.querySelector('.stock-tile').tabIndex).to.equal(-1);
    Object.assign(el, { state: 'failed', present: false });
    await settle(30);
    expect(el.querySelector('.stock-tile-trouble').title).to.contain('Not copied');
  });

  it('is dragged as the bin’s own type, carrying what it is — not a file yet', async () => {
    const el = await mount(foundItem('e'));
    const dataTransfer = new DataTransfer();
    let chosen = '';
    el.addEventListener('stock-choose', (event) => (chosen = event.detail.key));
    el.querySelector('.stock-tile').dispatchEvent(
      new DragEvent('dragstart', { dataTransfer, bubbles: true }),
    );
    expect(chosen).to.equal('openverse:e', 'the panel then shows how the copying goes');
    const payload = JSON.parse(dataTransfer.getData(MEDIA_DRAG_TYPE));
    expect(payload).to.deep.equal({
      ...{ type: 'stock', provider: 'openverse', id: 'e', filename: 'Picture e' },
    });
    expect(dataTransfer.getData('text/plain')).to.equal('https://example.org/p/e');
    endStockDrag();
  });
});
