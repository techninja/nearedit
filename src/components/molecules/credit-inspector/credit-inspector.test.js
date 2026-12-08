import { fixture, expect, waitUntil } from '@open-wc/testing';
import { clipOf, testClip, testEdl } from '#utils/edl/testkit.js';
import { getDoc, loadDoc, undo } from '#utils/editor/session.js';
import { inspectorModel } from '#utils/inspector/model.js';
import { clearLibrary, loadLibrary } from '#utils/media/library.js';
import { installFakeServer, mediaItem } from '#utils/media/testing/fakeServer.js';
import { settle } from '#utils/ui/testing/mockApi.js';
import './credit-inspector.js';

const BY = {
  ...{ title: 'Foggy forest', creator: 'A. Person', creatorUrl: 'https://example.org/a' },
  ...{ provider: 'openverse', license: 'cc-by-2.0', url: 'https://example.org/p/1' },
};
const doc = (first, second) =>
  testEdl({
    v1: [
      testClip('a', 0, 5, { sourceFile: '/media/a.jpg', ...(first && { credit: first }) }),
      testClip('b', 5, 10, { sourceFile: '/media/b.jpg', ...(second && { credit: second }) }),
    ],
  });
let el;
/** Mount the group for a selection; it follows the document as the inspector makes it. */
async function mount(edl, selection) {
  loadDoc(edl);
  el = await fixture('<credit-inspector style="display:block;width:280px"></credit-inspector>');
  el.model = inspectorModel(getDoc(), selection);
  await settle(40);
  return el;
}
const field = (name) => el.querySelector(`[data-credit="${name}"]`);
async function write(name, value, selection) {
  field(name).value = value;
  field(name).dispatchEvent(new Event('change', { bubbles: true }));
  el.model = inspectorModel(getDoc(), selection);
  await settle(40);
}

describe('credit-inspector', () => {
  afterEach(() => clearLibrary());

  it('shows what a clip owes: title, creator, source and licence, with their links', async () => {
    await mount(doc(BY), ['a']);
    expect(el.querySelector('details').open).to.equal(true);
    expect(el.querySelector('.credit-inspector-mark').textContent.trim()).to.equal('CC BY');
    expect(field('title').value).to.equal('Foggy forest');
    expect(field('creator').value).to.equal('A. Person');
    expect(field('url').value).to.equal('https://example.org/p/1');
    expect(field('license').value).to.equal('CC BY 2.0');
    const links = [...el.querySelectorAll('.credit-inspector-field a')].map((a) => a.href);
    expect(links).to.deep.equal([
      'https://example.org/a',
      'https://example.org/p/1',
      'https://creativecommons.org/licenses/by/2.0/',
    ]);
    const line = el.querySelector('.credit-inspector-line');
    expect(line.dataset.standing).to.equal('required');
    expect(line.textContent).to.contain('This credit is required by CC BY 2.0');
    expect(field('provider')).to.equal(null);
    el.querySelector('.credit-inspector-more').click();
    await settle(40);
    expect(field('provider').value).to.equal('openverse');
    expect(field('creatorUrl').value).to.equal('https://example.org/a');
  });

  it('edits a part as one undo step, reads a licence as written, and removes the credit', async () => {
    await mount(doc(BY), ['a']);
    await write('creator', 'B. Else', ['a']);
    expect(clipOf(getDoc(), 'a').credit.creator).to.equal('B. Else');
    await write('license', 'cc by-sa 4.0', ['a']);
    expect(clipOf(getDoc(), 'a').credit.license).to.equal('cc-by-sa-4.0');
    expect(field('license').value).to.equal('CC BY-SA 4.0');
    expect(el.querySelector('[data-standing="ask"]').textContent).to.contain('same licence');
    expect(undo() && undo() && !undo()).to.equal(true, 'two fields, two steps');
    expect(clipOf(getDoc(), 'a').credit).to.deep.equal(BY);
    el.model = inspectorModel(getDoc(), ['a']);
    await settle(40);
    el.querySelector('.credit-inspector-remove').click();
    expect(clipOf(getDoc(), 'a').credit).to.equal(undefined);
    el.model = inspectorModel(getDoc(), ['a']);
    await settle(40);
    expect(el.querySelector('details').open).to.equal(false);
    expect(el.querySelector('.credit-inspector-mark').textContent.trim()).to.equal('none');
  });

  it('takes a credit written by hand for anything', async () => {
    await mount(doc(null), ['a']);
    expect(el.querySelector('.credit-inspector-line').textContent).to.contain(
      'a friend’s photograph',
    );
    expect(el.querySelector('.credit-inspector-remove')).to.equal(null);
    await write('title', 'Night train', ['a']);
    await write('license', 'Used with permission', ['a']);
    expect(clipOf(getDoc(), 'a').credit).to.deep.equal({
      title: 'Night train',
      license: 'Used with permission',
    });
    expect(el.querySelector('.credit-inspector-line').textContent).to.contain(
      'cannot read “Used with permission” as a licence: the credit is treated as required',
    );
    await write('license', 'Public domain', ['a']);
    expect(el.querySelector('.credit-inspector-line').dataset.standing).to.equal('free');
    expect(el.querySelector('.credit-inspector-line').textContent).to.contain(
      'no credit is required',
    );
  });

  it('edits several clips at once, showing what differs as mixed', async () => {
    await mount(doc(BY, { ...BY, title: 'Another' }), ['a', 'b']);
    expect(field('title').value).to.equal('');
    expect(field('title').placeholder).to.equal('Mixed');
    expect(field('creator').value).to.equal('A. Person');
    await write('creator', 'Both', ['a', 'b']);
    expect(clipOf(getDoc(), 'a').credit.creator).to.equal('Both');
    expect(clipOf(getDoc(), 'b').credit).to.deep.equal({
      ...BY,
      title: 'Another',
      creator: 'Both',
    });
    expect(undo() && !undo()).to.equal(true, 'one step for both clips');
  });

  it('leaves a locked clip alone, and puts back the credit a file asks for', async () => {
    const source = { provider: 'nasa', id: 'PIA1', title: 'Earthrise', license: 'nasa' };
    const server = installFakeServer({
      'GET /api/media': { data: [mediaItem('b.jpg', { source })], total: 1 },
    });
    await loadLibrary('p1');
    server.restore();
    await mount(doc(BY), ['b']);
    await waitUntil(() => el.querySelector('.credit-inspector-restore'), 'no way back');
    el.querySelector('.credit-inspector-restore').click();
    expect(clipOf(getDoc(), 'b').credit).to.deep.equal({
      ...{ title: 'Earthrise', provider: 'nasa', license: 'nasa' },
    });
    expect(undo()).to.equal(true);
    const locked = { ...inspectorModel(getDoc(), ['a']), locked: true };
    el.model = locked;
    await settle(40);
    expect(field('title').disabled).to.equal(true);
    expect(el.querySelector('.credit-inspector-remove').disabled).to.equal(true);
  });

  it('is not shown without a selection', async () => {
    await mount(doc(BY), []);
    expect(el.querySelector('details')).to.equal(null);
  });
});
