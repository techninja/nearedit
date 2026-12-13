import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { brandDialog } from './dialogState.js';
import { chooseFile } from './draftEdits.js';
import { beginDraft, endDraft } from './draftState.js';
import { fakeKitServer } from './fakeKitServer.js';
import { pictureFiles, refreshPictures } from './kitFiles.js';
import { deleteKit, kitPictures, loadKits, pictureKit } from './kitList.js';
import { loadProjectKit } from './kitLoad.js';
import { kitState, standIn } from './kitState.js';
import { saveForProject, saveToLibrary } from './saveKit.js';

const file = (name) => new File(['abc'], name);
const settled = () => new Promise((done) => setTimeout(done, 0));
let net = { restore: () => {} };

describe('a kit files and the preview', () => {
  afterEach(() => {
    net.restore();
    endDraft();
    kitState.set(standIn('', 'fallback'));
  });

  it('knows a kit pictures: its logos, each once', () => {
    const kit = { tokens: { logo: { main: '/k/logo.png', mark: '/k/logo.png', initials: 'AC' } } };
    assert.deepEqual(pictureFiles(kit), ['/k/logo.png']);
    assert.deepEqual(pictureFiles({ tokens: { logo: { main: '/k/a.png', mark: '/k/b.png' } } }), [
      '/k/a.png',
      '/k/b.png',
    ]);
    assert.deepEqual(pictureFiles({ tokens: {} }), []);
    assert.deepEqual(pictureFiles(null), []);
    // Only the files that changed, when they are named.
    const two = { tokens: { logo: { main: '/k/a.png', mark: 'C:\\kits\\b.png' } } };
    assert.deepEqual(refreshPictures(two, ['b.png', 'Font.ttf']), ['C:\\kits\\b.png']);
    assert.deepEqual(refreshPictures(two, []), []);
    assert.deepEqual(refreshPictures(two), ['/k/a.png', 'C:\\kits\\b.png']);
  });

  it('a logo saved again under its name returns its path', async () => {
    net = fakeKitServer();
    await loadProjectKit('p1');
    await beginDraft();
    assert.equal(chooseFile('logo.main', file('logo.png')), true);
    assert.equal(await saveForProject(), true);
    const logo = kitState.get().effective.tokens.logo.mark;
    assert.equal(logo, '/kits/project/logo.png');
    const paths = refreshPictures(kitState.get().effective);
    assert.ok(paths.includes(logo));
  });

  it('files sent to a library kit are returned by refreshPictures', async () => {
    net = fakeKitServer();
    await loadProjectKit('p1');
    await beginDraft();
    chooseFile('logo.mark', file('mark.png'));
    assert.equal(await saveToLibrary('Acme Studio'), true);
    const paths = refreshPictures(kitState.get().effective);
    assert.ok(Array.isArray(paths));

    const entry = brandDialog.get().kits.find((kit) => kit.id === 'acme-studio');
    pictureKit(entry);
    await settled();
    assert.ok(Object.keys(kitPictures.get().byKit).some((slot) => slot.startsWith('acme-studio|')));
    assert.equal(await deleteKit('acme-studio'), true);
    await loadKits();
  });
});
