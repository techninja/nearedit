import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { store } from 'hybrids';
import ViewState from '#store/ViewState.js';
import { kitState, standIn } from '#utils/brandUi/kitState.js';
import { addElementItem } from '#utils/brandUi/addElement.js';
import { creditCards, credits, setCredit } from '#utils/edl/index.js';
import { clipOf, deepFreeze, testClip, testEdl } from '#utils/edl/testkit.js';
import * as session from '#utils/editor/session.js';
import { getSelection } from '#utils/editor/view.js';
import { CREDIT_ROWS, changedCredit, creditFields, readLicense } from './creditForm.js';
import { setCreditField, shownLicense } from './creditForm.js';
import { creditStanding, creditSubject } from './creditSubject.js';
import { cardInfo, placeCreditsCard } from './creditsCard.js';
import { creditsChoice, startingCredits, withCredits } from './exportCredits.js';
import { exportNoteModel } from './exportParts.js';

const BY = {
  ...{ title: 'Foggy forest', creator: 'A. Person', provider: 'openverse' },
  ...{ license: 'cc-by-4.0', url: 'https://example.org/p/1' },
};
const SA = { title: 'Harbour', creator: 'Lin', license: 'cc-by-sa-4.0', url: 'https://x.org/2' };
const FREE = { title: 'Old map', license: 'public-domain' };
const doc = (first = BY, second) =>
  testEdl({
    v1: [
      testClip('a', 0, 5, { sourceFile: '/p/a.jpg', ...(first && { credit: first }) }),
      testClip('b', 5, 10, { sourceFile: '/p/b.jpg', ...(second && { credit: second }) }),
    ],
  });
const refs = (edl, ids) => ids.map((id) => ({ clip: clipOf(edl, id), track: edl.tracks[0] }));

beforeEach(async () => {
  kitState.set(standIn('p1', 'fallback'));
  await store.set(ViewState, { selection: [], cursorPosition: 0 });
});

describe('the Credit form', () => {
  it('reads a licence as people write it', () => {
    assert.equal(readLicense('CC BY 4.0'), 'cc-by-4.0');
    assert.equal(readLicense(' cc by-sa 3.0 '), 'cc-by-sa-3.0');
    assert.equal(readLicense('CC BY'), 'cc-by-4.0');
    assert.equal(readLicense('cc0'), 'cc0-1.0');
    assert.equal(readLicense('Public domain'), 'public-domain');
    assert.equal(readLicense('https://creativecommons.org/licenses/by-nc/2.0/'), 'cc-by-nc-2.0');
    assert.equal(readLicense('Used with permission'), 'Used with permission');
    assert.equal(readLicense(''), '');
    assert.equal(shownLicense('cc-by-sa-3.0-de'), 'CC BY-SA 3.0 DE');
    assert.equal(shownLicense('Used with permission'), 'Used with permission');
    assert.equal(shownLicense(undefined), '');
  });

  it('changes one part and keeps the others', () => {
    assert.deepEqual(changedCredit(BY, 'creator', '  B. Else '), { ...BY, creator: 'B. Else' });
    const { creator: _gone, ...rest } = BY;
    assert.deepEqual(changedCredit(BY, 'creator', ''), rest);
    assert.equal(changedCredit(undefined, 'license', 'CC0').license, 'cc0-1.0');
    const linked = { ...BY, licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' };
    assert.equal(changedCredit(linked, 'license', 'cc by-sa 4.0').licenseUrl, undefined);
    assert.equal(changedCredit(linked, 'title', 'Other').licenseUrl, linked.licenseUrl);
  });

  it('writes a field into every selected clip, by hand for anything, and removes', () => {
    const edl = deepFreeze(doc(BY, null));
    const named = setCreditField(edl, ['a', 'b'], 'creator', 'Someone');
    assert.equal(clipOf(named, 'a').credit.creator, 'Someone');
    assert.equal(clipOf(named, 'a').credit.title, 'Foggy forest', 'the rest is kept');
    assert.deepEqual(clipOf(named, 'b').credit, { creator: 'Someone' }, 'written by hand');
    const emptied = setCreditField(setCreditField(named, ['b'], 'creator', ''), ['b'], 'title', '');
    assert.equal(clipOf(emptied, 'b').credit, undefined, 'a credit that says nothing is removed');
    assert.equal(setCreditField(edl, ['a'], 'title', 'Foggy forest'), edl, 'nothing changed');
    assert.equal(setCreditField(edl, ['gone'], 'title', 'x'), edl);
  });

  it('shows what the selection shares, and what differs as mixed', () => {
    const edl = doc(BY, { ...BY, title: 'Another' });
    const fields = creditFields(refs(edl, ['a', 'b']));
    assert.deepEqual(fields.title, { value: '', mixed: true });
    assert.deepEqual(fields.creator, { value: 'A. Person', mixed: false });
    assert.deepEqual(fields.creatorUrl, { value: '', mixed: false });
    assert.deepEqual(
      CREDIT_ROWS.filter((row) => !row.more).map((row) => row.label),
      ['Title', 'Creator', 'Source', 'Licence'],
    );
  });
});

describe('what the Credit group says', () => {
  it('says plainly when a licence requires the credit', () => {
    assert.match(creditStanding('cc-by-4.0').line, /^This credit is required by CC BY 4\.0\./);
    assert.match(creditStanding('nasa').line, /required by NASA media guidelines\./);
    assert.equal(creditStanding('cc-by-4.0').standing, 'required');
    assert.equal(creditStanding('cc0-1.0').standing, 'free');
    assert.match(creditStanding('public-domain').line, /no credit is required/);
    assert.match(creditStanding('Used with permission').line, /cannot read “Used with permission”/);
    assert.equal(creditStanding('').standing, 'required');
    assert.match(creditStanding('cc-by-nc-sa-4.0').asks.join(' '), /same licence.*earn money/);
  });

  it('is about the selected clips, their mark, and a credit that can be put back', () => {
    const edl = doc(BY, null);
    const one = creditSubject({ refs: refs(edl, ['a']) });
    assert.deepEqual([one.credited, one.standing, one.mark.text], [1, 'required', 'CC BY']);
    const none = creditSubject({ refs: refs(edl, ['b']) }, (file) =>
      file === '/p/b.jpg' ? { title: 'Dunes', license: 'cc0-1.0' } : null,
    );
    assert.deepEqual([none.credited, none.standing, none.mark], [0, 'none', null]);
    assert.deepEqual(none.restorable, ['b'], 'its file names a source');
    assert.deepEqual(creditSubject({ refs: refs(edl, ['b']) }).restorable, []);
    const both = creditSubject({ refs: refs(doc(BY, FREE), ['a', 'b']) });
    assert.equal(both.standing, 'mixed');
    assert.match(both.line, /2 of 2 selected clips carry a credit; 1 of them is required/);
    assert.equal(creditSubject({ refs: [] }), null);
    assert.equal(creditSubject({}), null);
  });
});

describe('credits at export', () => {
  it('switches the credits file on when the timeline owes any', () => {
    assert.equal(startingCredits(doc(BY)), 'txt');
    assert.equal(startingCredits(doc(null)), '');
    assert.equal(creditsChoice('md'), 'md');
    assert.equal(creditsChoice('pdf'), '');
  });

  it('asks for the file only when the part that is rendered owes something', () => {
    const edl = doc(BY, null);
    const request = { projectId: 'p', edl };
    assert.deepEqual(withCredits(request, 'md'), { ...request, credits: 'md' });
    assert.equal(withCredits(request, ''), request);
    assert.equal(withCredits({ projectId: 'p', edl: doc(null) }, 'txt').credits, undefined);
    const later = { ...request, range: { start: 6, end: 9 } };
    assert.equal(withCredits(later, 'txt'), later, 'the range shows no credited clip');
    assert.equal(withCredits({ ...request, range: { start: 1, end: 9 } }, 'txt').credits, 'txt');
  });

  it('notes a credit that would go missing, and a card that fell behind', () => {
    const card = { owed: 1, cards: 0, stale: false };
    assert.equal(exportNoteModel(doc(BY), 'txt', card).kind, '');
    const missing = exportNoteModel(doc(BY, SA), '', card);
    assert.equal(missing.kind, 'missing');
    assert.match(missing.title, /^2 sources have to be credited/);
    assert.equal(exportNoteModel(doc(FREE), '', card).kind, '', 'nothing is a must');
    assert.equal(exportNoteModel(doc(BY), '', { ...card, cards: 1 }).kind, '', 'the card gives it');
    assert.equal(exportNoteModel(doc(BY), 'txt', { owed: 1, cards: 1, stale: true }).kind, 'stale');
  });
});

describe('the credits card', () => {
  it('is placed after everything else, filled in from the timeline, as one undo step', async () => {
    session.loadDoc(doc(BY, SA));
    assert.deepEqual(cardInfo(), { owed: 2, cards: 0, stale: false });
    const { clipId, message } = placeCreditsCard();
    const card = clipOf(session.getDoc(), clipId);
    assert.equal(card.element.id, 'credits');
    assert.equal(card.timelineStart, 10);
    assert.match(card.element.slots.c1, /Foggy forest/);
    assert.match(card.element.slots.c2, /Harbour/);
    assert.match(message, /^Added the credits card at 00:00:10:00 — 2 credits, filled in/);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(getSelection(), [clipId]);
    assert.deepEqual(cardInfo(), { owed: 2, cards: 1, stale: false });
    assert.equal(creditSubject({ refs: [{ clip: card }] }), null, 'the card itself owes nothing');
    assert.match(placeCreditsCard().message, /up to date: 2 credits/);
    // The tile of the Create tab, and a drop on the timeline, place the card too.
    assert.equal(addElementItem('credits').clipId, clipId, 'no second card');
    session.edit((edl) => setCredit(edl, ['b'], null));
    assert.equal(cardInfo().stale, true);
    assert.match(placeCreditsCard().message, /^Updated the credits card: 1 credit$/);
    assert.equal(clipOf(session.getDoc(), clipId).element.slots.c2, '');
    session.edit((edl) => setCredit(edl, ['a'], null));
    assert.match(placeCreditsCard().message, /taken away/);
    assert.equal(creditCards(session.getDoc()).length, 0);
    assert.equal(credits(session.getDoc()).length, 0);
  });

  it('says what to do when nothing carries a credit', () => {
    session.loadDoc(doc(null));
    const before = session.getDoc();
    const { clipId, message } = addElementItem('credits');
    assert.equal(clipId, '');
    assert.match(message, /Nothing on the timeline carries a credit yet/);
    assert.equal(session.getDoc(), before);
    assert.equal(session.canUndo(), false);
  });
});
