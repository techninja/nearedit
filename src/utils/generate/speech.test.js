import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  READING_RATE,
  estimateSpeech,
  sentencesOf,
  splitParagraphs,
  spreadWords,
  typedWords,
} from './speech.js';
import { describe as describeBlock, generateJobLabel } from './block.js';
import { generateKey } from './key.js';
import { generatedCredit, isGeneratedCredit } from './credit.js';

describe('a script in paragraphs', () => {
  it('parts a script at its empty lines; a line break inside a paragraph is a blank', () => {
    const script = '  One line\nand another.  \n\n\n Two.\r\n\r\nThree\tis   here. \n \n';
    assert.deepEqual(splitParagraphs(script), ['One line and another.', 'Two.', 'Three is here.']);
  });

  it('takes every line for a paragraph when there is no empty line at all', () => {
    assert.deepEqual(splitParagraphs('First line.\nSecond line.\n'), [
      'First line.',
      'Second line.',
    ]);
    assert.deepEqual(splitParagraphs('Only this.'), ['Only this.']);
  });

  it('leaves out what says nothing', () => {
    assert.deepEqual(splitParagraphs('—\n\n...\n\nYes.\n\n   '), ['Yes.']);
    assert.deepEqual(splitParagraphs(''), []);
    assert.deepEqual(splitParagraphs(/** @type {any} */ (null)), []);
  });

  it('keeps the words as they were typed', () => {
    assert.deepEqual(typedWords(' “Cut!” — she said,\n$5. Done '), [
      ...['“Cut!”', '—', 'she', 'said,', '$5.', 'Done'],
    ]);
    assert.deepEqual(typedWords(7), []);
  });
});

describe('how long a text takes to say', () => {
  const PARAGRAPH =
    'Every edit starts with a cut. You watch the footage, you find the moment that matters, ' +
    'and you take away everything that hides it.';

  it('grows with the letters and the pauses, and shrinks with the speed', () => {
    const one = estimateSpeech('Every edit starts with a cut.');
    assert.ok(one > 1.5 && one < 2.5, `${one}`);
    assert.ok(estimateSpeech(PARAGRAPH) > one * 3);
    assert.ok(estimateSpeech('Every edit, starts; with a cut.') > one, 'marks ask for pauses');
    assert.ok(Math.abs(estimateSpeech(PARAGRAPH, 2) * 2 - estimateSpeech(PARAGRAPH)) < 0.4);
    assert.equal(estimateSpeech(PARAGRAPH, 0), estimateSpeech(PARAGRAPH), 'no speed is speed 1');
  });

  it('is never nothing: the shortest stand-in lasts half a second', () => {
    assert.deepEqual(
      [estimateSpeech(''), estimateSpeech('A.'), estimateSpeech(null)],
      [0.5, 0.5, 0.5],
    );
    assert.ok(READING_RATE > 10 && READING_RATE < 20);
  });

  it('spreads the words of a text over a length, each by its letters, pauses at the marks', () => {
    const words = spreadWords('Hello, world. Bye now!', 3);
    assert.deepEqual(
      words.map((one) => one.word),
      ['Hello,', 'world.', 'Bye', 'now!'],
    );
    assert.equal(words[0].start, 0.1, 'a breath before the first word');
    assert.equal(words.at(-1).end, 2.75, 'and silence after the last');
    for (const [i, word] of words.entries()) {
      assert.ok(word.end > word.start);
      if (i) assert.ok(word.start >= words[i - 1].end);
    }
    assert.ok(words[1].start - words[0].end > 0.2, 'a comma is a pause');
    assert.ok(
      words[2].start - words[1].end > words[1].start - words[0].end,
      'a full stop a longer one',
    );
    assert.equal(words[3].start, words[2].end, 'no mark, no pause');
    const equal = spreadWords('one two', 2);
    const lengths = equal.map((one) => Math.round((one.end - one.start) * 1000));
    assert.equal(lengths[0], lengths[1], 'the same letters, the same time');
  });

  it('spreads into whatever there is: no length, no words', () => {
    assert.deepEqual(spreadWords('a b', 0), [
      { word: 'a', start: 0, end: 0 },
      { word: 'b', start: 0, end: 0 },
    ]);
    assert.deepEqual(spreadWords('', 5), []);
    assert.equal(spreadWords('word', NaN)[0].end, 0);
  });

  it('finds the sentences of timed words — not at a title, an initial or "U.S."', () => {
    const text =
      'In 1998, Dr. Smith paid J. Doe. The U.S. lab opened at 10 a.m. Then it closed, i.e. shut. “Really?” Yes';
    const sentences = sentencesOf(spreadWords(text, 12));
    assert.deepEqual(
      sentences.map((one) => one.text),
      [
        'In 1998, Dr. Smith paid J. Doe.',
        'The U.S. lab opened at 10 a.m.',
        'Then it closed, i.e. shut.',
        '“Really?”',
        'Yes',
      ],
    );
    assert.deepEqual(
      sentences.map((one) => one.id),
      [0, 1, 2, 3, 4],
    );
    assert.ok(
      sentences.every((one, i) => one.end > one.start && (!i || one.start >= sentences[i - 1].end)),
    );
    assert.deepEqual(sentencesOf([]), []);
  });
});

describe('speech as a description', () => {
  const SAID = { kind: 'speech', text: ' Every edit starts\nwith a cut. ', voice: 'af_heart' };

  it('is a text, a voice, a speed and an engine — nothing of a picture', () => {
    assert.deepEqual(describeBlock(SAID), {
      ...{ kind: 'speech', text: 'Every edit starts\nwith a cut.', voice: 'af_heart' },
      ...{ speed: 1, engine: '' },
    });
    const odd = { kind: 'speech', text: 7, voice: 'a b', speed: 9, engine: '../x', seed: 3 };
    assert.deepEqual(describeBlock(odd), {
      ...{ kind: 'speech', text: '', voice: '', speed: 2, engine: '' },
    });
    assert.equal(describeBlock({ ...SAID, speed: '0.75' }).speed, 0.75);
  });

  it('has another key for another text, voice, speed or engine, and for nothing else', () => {
    const key = (/** @type {object} */ change) =>
      generateKey(describeBlock({ ...SAID, ...change }), 'b');
    const keys = [
      {},
      { text: 'Every edit ends.' },
      { voice: 'bm_george' },
      { speed: 1.2 },
      { engine: 'openai' },
    ];
    assert.equal(new Set(keys.map(key)).size, 5);
    assert.equal(key({ takes: [], take: 0, prompt: 'ignored', seed: 9 }), key({}));
  });

  it('names its job by its first line, and its credit as a generated voice', () => {
    assert.equal(generateJobLabel(SAID), 'Generate speech: Every edit starts');
    const credit = generatedCredit({
      kind: 'speech',
      model: 'Kokoro — af_heart',
      license: 'Apache 2.0',
    });
    assert.deepEqual(credit, {
      ...{ title: 'AI-generated voice', creator: 'Kokoro — af_heart', provider: 'generated' },
      license: 'Apache 2.0',
    });
    assert.equal(isGeneratedCredit(credit), true);
  });
});
