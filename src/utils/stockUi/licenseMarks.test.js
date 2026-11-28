import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SWITCHES, creditRequired, licenseMark, licenseSentence } from './licenseMarks.js';
import { SHAPES, searchShape, shapeChoices, shapeOf, timelineShape } from './shape.js';

describe('licence marks', () => {
  it('names a licence shortly and says by its tone how much it asks for', () => {
    const marks = {
      'cc0-1.0': ['CC0', 'free'],
      'pdm-1.0': ['Public domain', 'free'],
      'public-domain': ['Public domain', 'free'],
      'cc-by-4.0': ['CC BY', 'credit'],
      'cc-by-2.0': ['CC BY', 'credit'],
      'cc-by-sa-3.0-de': ['CC BY-SA', 'care'],
      'cc-by-nc-4.0': ['CC BY-NC', 'care'],
      'cc-by-nc-sa-4.0': ['CC BY-NC-SA', 'care'],
      nasa: ['NASA', 'credit'],
      unsplash: ['Unsplash', 'credit'],
      pexels: ['Pexels', 'credit'],
    };
    for (const [id, [text, tone]] of Object.entries(marks)) {
      const mark = licenseMark(id);
      assert.deepEqual([mark.text, mark.tone], [text, tone], id);
      assert.ok(mark.sentence.startsWith(mark.name), `${id}: the sentence names the licence`);
    }
    assert.equal(licenseMark('cc-by-sa-3.0-de').name, 'CC BY-SA 3.0 DE');
    assert.match(licenseMark('cc-by-4.0').url, /creativecommons\.org\/licenses\/by\/4\.0/);
  });

  it('says in plain words what a licence asks for', () => {
    assert.match(licenseSentence('cc0-1.0'), /No credit is owed/);
    assert.match(licenseSentence('cc-by-4.0'), /Asks for a credit/);
    assert.doesNotMatch(licenseSentence('cc-by-4.0'), /Share alike|Non-commercial/);
    assert.match(licenseSentence('cc-by-sa-4.0'), /published under the same licence/);
    assert.match(licenseSentence('cc-by-nc-4.0'), /may not be used to earn money/);
    assert.match(licenseSentence('nasa'), /NASA is named as the source/);
    assert.match(licenseSentence('unsplash'), /Unsplash API/);
  });

  it('keeps words of one’s own as they were written, and treats them as asking', () => {
    const mark = licenseMark('Used with permission');
    assert.equal(mark.text, 'Used with permission');
    assert.equal(mark.tone, 'unknown');
    assert.equal(mark.url, '');
    assert.match(mark.sentence, /“Used with permission” is not a licence NearEdit can read/);
    assert.equal(licenseMark('').text, 'No licence named');
    assert.match(licenseSentence(undefined), /No licence is named/);
  });

  it('knows when a credit is a must', () => {
    assert.equal(creditRequired('cc-by-4.0'), true);
    assert.equal(creditRequired('nasa'), true);
    assert.equal(creditRequired('something else'), true);
    assert.equal(creditRequired(''), true);
    assert.equal(creditRequired('cc0-1.0'), false);
    assert.equal(creditRequired('public-domain'), false);
  });

  it('says what switching a licence in means', () => {
    assert.match(SWITCHES.shareAlike.means, /same licence/);
    assert.match(SWITCHES.nonCommercial.means, /earn money/);
  });
});

describe('the shape of a search', () => {
  it('reads the shape of a frame as the server does', () => {
    assert.equal(shapeOf(1920, 1080), 'wide');
    assert.equal(shapeOf(1080, 1920), 'tall');
    assert.equal(shapeOf(1080, 1080), 'square');
    assert.equal(shapeOf(1150, 1000), 'square');
    assert.equal(shapeOf(1160, 1000), 'wide');
    assert.equal(shapeOf(0, 1000), '');
  });

  it('starts on the timeline’s own shape until somebody chooses', () => {
    assert.equal(timelineShape('1080x1920'), 'tall');
    assert.equal(timelineShape('1080x1080'), 'square');
    assert.equal(timelineShape(undefined), 'wide');
    assert.equal(searchShape(null, '1080x1920'), 'tall');
    assert.equal(searchShape('auto', '1920x1080'), 'wide');
    assert.equal(searchShape('', '1080x1920'), '', 'any shape was chosen');
    assert.equal(searchShape('square', '1080x1920'), 'square');
  });

  it('labels the timeline’s shape among the choices', () => {
    const choices = shapeChoices('1080x1920');
    assert.deepEqual(
      choices.map((choice) => choice.id),
      SHAPES.map((shape) => shape.id),
    );
    assert.equal(choices.find((choice) => choice.id === 'tall').label, 'Tall — like the timeline');
    assert.equal(choices.find((choice) => choice.id === 'wide').label, 'Wide');
  });
});
