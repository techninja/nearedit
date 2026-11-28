import { fixture, expect, oneEvent } from '@open-wc/testing';
import { shapeChoices } from '#utils/stockUi/shape.js';
import { PROVIDERS } from '#utils/stockUi/testkit.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './stock-search.js';

const mount = async (props = {}) => {
  const el = await fixture('<stock-search style="display:block;width:280px"></stock-search>');
  const shapes = shapeChoices('1080x1920');
  Object.assign(el, {
    providers: PROVIDERS,
    provider: 'openverse',
    shape: 'tall',
    shapes,
    ...props,
  });
  await settle(30);
  return el;
};
const type = (el, name, value) => {
  const field = el.querySelector(`[name="${name}"]`);
  if (field.type === 'checkbox') field.checked = value;
  else field.value = value;
  field.dispatchEvent(
    new Event(field.tagName === 'INPUT' && field.type !== 'checkbox' ? 'input' : 'change', {
      bubbles: true,
    }),
  );
};

describe('stock-search', () => {
  it('offers the providers — one that cannot be asked says so — and the shapes', async () => {
    const el = await mount();
    const providers = [...el.querySelectorAll('select[name="provider"] option')];
    expect(providers.map((option) => option.textContent)).to.deep.equal([
      ...['Openverse', 'NASA', 'Unsplash — needs a key'],
    ]);
    expect(el.querySelector('select[name="provider"]').value).to.equal('openverse');
    const shape = el.querySelector('select[name="shape"]');
    expect(shape.value).to.equal('tall', 'the timeline’s own shape');
    expect(shape.selectedOptions[0].textContent).to.equal('Tall — like the timeline');
    expect([...shape.options].map((option) => option.value)).to.deep.equal([
      ...['', 'wide', 'tall', 'square'],
    ]);
  });

  it('has the two licence switches off, each saying what switching it on means', async () => {
    const el = await mount();
    const [alike, money] = el.querySelectorAll('.stock-search-licences input');
    expect([alike.checked, money.checked]).to.deep.equal([false, false]);
    expect(alike.closest('label').title).to.contain('published under the same licence');
    expect(money.closest('label').title).to.contain('may not be used to earn money');
    expect(el.querySelector('.stock-search-means')).to.equal(null);
    setTimeout(() => type(el, 'shareAlike', true));
    expect((await oneEvent(el, 'stock-change')).detail).to.deep.equal({ shareAlike: true });
    el.shareAlike = true;
    await settle(30);
    expect(el.querySelector('.stock-search-means').textContent).to.contain('Share alike.');
    expect(el.querySelector('.stock-search-means').textContent).to.contain('same licence');
  });

  it('says honestly where a search sends the words', async () => {
    const el = await mount({ provider: 'nasa' });
    expect(el.querySelector('.stock-search-sent').textContent).to.contain(
      'Searching sends your words to NASA',
    );
  });

  it('reports what is typed and chosen, and searches on Enter — never by itself', async () => {
    const el = await mount();
    const go = el.querySelector('.stock-search-go');
    expect(go.disabled).to.equal(true, 'no words yet');
    setTimeout(() => type(el, 'query', 'forest'));
    expect((await oneEvent(el, 'stock-change')).detail).to.deep.equal({ query: 'forest' });
    el.query = 'forest';
    await settle(30);
    expect(go.disabled).to.equal(false);
    setTimeout(() => type(el, 'provider', 'nasa'));
    expect((await oneEvent(el, 'stock-change')).detail).to.deep.equal({ provider: 'nasa' });
    setTimeout(() => type(el, 'shape', ''));
    expect((await oneEvent(el, 'stock-change')).detail).to.deep.equal({ shape: '' });
    setTimeout(() => el.querySelector('form').requestSubmit());
    await oneEvent(el, 'stock-search');
  });

  it('cannot search a provider that needs a key, nor twice at once', async () => {
    const el = await mount({ provider: 'unsplash', query: 'forest' });
    expect(el.querySelector('.stock-search-go').disabled).to.equal(true);
    Object.assign(el, { provider: 'openverse', busy: true });
    await settle(30);
    expect(el.querySelector('.stock-search-go').disabled).to.equal(true);
    expect(el.querySelector('.stock-search-go .spinner')).to.exist;
  });

  it('keeps typing away from the editor’s shortcuts, and takes the keyboard when asked', async () => {
    const el = await mount();
    let heard = 0;
    const count = () => heard++;
    document.addEventListener('keydown', count);
    const box = el.querySelector('input[type="search"]');
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
    document.removeEventListener('keydown', count);
    expect(heard).to.equal(0);
    el.grab = 1;
    await settle(80);
    expect(document.activeElement).to.equal(box);
  });
});
