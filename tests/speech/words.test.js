/**
 * When each word of a narration is heard: the engine's own times on the
 * words as typed; without them the clock of a transcriber, lined up with
 * the known text; without a transcriber the words spread by their length.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  alignHeard,
  commonWords,
  ownWords,
  timeWords,
  transcriptPatch,
} from '../../src/api/speech/index.js';
import * as kit from './kit.js';

/** What a recogniser makes of a text: `word:start:end` pieces. */
const heard = (/** @type {string} */ line) =>
  line.split(' ').map((piece) => {
    const [word, start, end] = piece.split(':');
    return { word, start: Number(start), end: Number(end) };
  });
const times = (/** @type {any[]} */ words) => words.map((one) => [one.word, one.start, one.end]);

describe('the words of a narration in time', () => {
  it('finds the words two lists share, in order', () => {
    assert.deepEqual(commonWords(['a', 'b', 'c', 'd'], ['b', 'x', 'd']), [
      [1, 0],
      [3, 2],
    ]);
    assert.deepEqual(commonWords(['', 'the'], ['', 'the']), [[1, 1]], 'a word of marks is none');
    assert.deepEqual(commonWords([], ['a']), []);
  });

  it('keeps the typed words and takes the clock of what was heard', () => {
    const typed = 'Every edit, starts with a “cut”.'.split(' ');
    const said = heard(
      'every:0.1:0.4 edit:0.5:0.8 starts:0.9:1.2 with:1.3:1.4 a:1.5:1.6 cut:1.7:2',
    );
    assert.deepEqual(times(alignHeard(typed, said, 2.4)), [
      ['Every', 0.1, 0.4],
      ['edit,', 0.5, 0.8],
      ['starts', 0.9, 1.2],
      ['with', 1.3, 1.4],
      ['a', 1.5, 1.6],
      ['“cut”.', 1.7, 2],
    ]);
  });

  it('gives what was heard differently the time it was heard in', () => {
    // "1998" is heard as three words, "Dr." as "doctor": they share the time between the
    // words around them, by their letters — four to two.
    const typed = 'In 1998, Dr. Smith agreed.'.split(' ');
    const said = heard(
      'in:0:0.2 nineteen:0.3:0.7 ninety:0.7:1 eight:1:1.3 doctor:1.5:1.9 smith:2:2.4 agreed:2.5:3',
    );
    assert.deepEqual(times(alignHeard(typed, said, 3.2)), [
      ['In', 0, 0.2],
      ['1998,', 0.3, 1.367],
      ['Dr.', 1.367, 1.9],
      ['Smith', 2, 2.4],
      ['agreed.', 2.5, 3],
    ]);
  });

  it('fills what was not heard at all, before, between and after', () => {
    const typed = 'Well — the cut works. Yes.'.split(' ');
    const said = heard('the:1:1.2 cut:1.2:1.6 works:1.6:2');
    const aligned = alignHeard(typed, said, 3);
    assert.deepEqual(times(aligned), [
      ['Well', 0, 0.8],
      ['—', 0.8, 1],
      ['the', 1, 1.2],
      ['cut', 1.2, 1.6],
      ['works.', 1.6, 2],
      ['Yes.', 2, 3],
    ]);
    for (const [i, word] of aligned.entries())
      assert.ok(word.end >= word.start && (!i || word.start >= aligned[i - 1].start));
  });

  it('does not believe a transcriber that heard another text', () => {
    const typed = 'Every edit starts with a cut.'.split(' ');
    assert.equal(alignHeard(typed, heard('thank:0:1 you:1:2 for:2:3 watching:3:4'), 4), null);
    assert.equal(alignHeard(typed, [], 4), null);
    assert.equal(alignHeard(typed, /** @type {any} */ (null), 4), null);
    assert.equal(alignHeard([], heard('a:0:1'), 1), null);
  });

  it('takes an engine’s own times only when there is one for every typed word', () => {
    const typed = ['Hello,', 'world.'];
    const given = [
      { word: 'hello', start: 0.1, end: 0.5 },
      { word: 'world', start: 0.4, end: 0.3 },
    ];
    assert.deepEqual(ownWords(typed, given), [
      { word: 'Hello,', start: 0.1, end: 0.5 },
      { word: 'world.', start: 0.4, end: 0.4 },
    ]);
    assert.equal(ownWords(typed, given.slice(1)), null);
    assert.equal(ownWords(typed, [given[0], { word: 'x', start: 'soon', end: 1 }]), null);
    assert.equal(ownWords(typed, null), null);
    assert.equal(ownWords([], []), null);
  });

  describe('timeWords', () => {
    let box;
    let file;
    const TEXT = 'Every edit starts with a cut.';
    before(() => {
      box = kit.speechSandbox('speech-words');
      file = join(box.root, 'said.wav');
      writeFileSync(file, kit.toneWav(2.4));
    });
    after(() => box.cleanup());

    it('prefers the engine, then a transcriber, then the length of the words', async () => {
      const own = TEXT.split(' ').map((word, i) => ({ word, start: i * 0.3, end: i * 0.3 + 0.2 }));
      const never = async () => assert.fail('nobody needs to listen');
      const engine = await timeWords(TEXT, { file, words: own }, { engine: 'kokoro', hear: never });
      assert.deepEqual(
        [engine.provider, engine.note, engine.words[5]],
        ['kokoro', '', { word: 'cut.', start: 1.5, end: 1.7 }],
      );

      const asked = [];
      const hear = async (/** @type {string} */ path, /** @type {any} */ options) => {
        asked.push([path, options.language]);
        return {
          name: 'faster-whisper',
          words: heard(
            'every:0.1:0.4 edit:0.5:0.8 starts:0.9:1.2 with:1.3:1.4 a:1.5:1.6 cut:1.7:2',
          ),
        };
      };
      const listened = await timeWords(
        TEXT,
        { file, words: null },
        { engine: 'openai', language: 'en-GB', hear },
      );
      assert.deepEqual(asked, [[file, 'en']]);
      assert.deepEqual([listened.provider, listened.note], ['faster-whisper+text', '']);
      assert.deepEqual(listened.words.at(-1), { word: 'cut.', start: 1.7, end: 2 });

      const spread = await timeWords(
        TEXT,
        { file, words: null },
        { engine: 'system', hear: async () => null },
      );
      assert.equal(spread.provider, 'spread');
      assert.match(spread.note, /no transcriber is set up/);
      assert.deepEqual(
        spread.words.map((one) => one.word),
        TEXT.split(' '),
      );
      assert.ok(spread.words.at(-1).end <= 2.4 && spread.words[0].start >= 0);

      const deaf = async () => ({
        name: 'whisper-cpp',
        words: heard('thanks:0:1 for:1:2 watching:2:2.4'),
      });
      const unheard = await timeWords(
        TEXT,
        { file, words: null },
        { engine: 'system', hear: deaf },
      );
      assert.equal(unheard.provider, 'spread');
      assert.match(unheard.note, /what whisper-cpp heard is not this text/);
    });

    it('writes the transcript as the transcribers do', () => {
      const words = [
        { word: 'Cut.', start: 0.1, end: 0.5 },
        { word: 'Print', start: 0.9, end: 1.2 },
        { word: 'it!', start: 1.2, end: 1.4 },
      ];
      assert.deepEqual(transcriptPatch({ words, provider: 'kokoro', note: '' }, 'en-US'), {
        type: 'audio',
        transcript: words,
        segments: [
          { id: 0, start: 0.1, end: 0.5, text: 'Cut.' },
          { id: 1, start: 0.9, end: 1.4, text: 'Print it!' },
        ],
        language: 'en',
        transcriptProvider: 'kokoro',
      });
      assert.equal(transcriptPatch({ words, provider: 'estimate', note: '' }).language, '');
    });
  });
});
