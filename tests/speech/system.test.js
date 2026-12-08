/**
 * The voice of the operating system. `say` (macOS) and Windows speech
 * could not be run where this was written: they are checked against what
 * their documentation says they print and take, through a pretend process
 * runner. `espeak-ng` is checked the same way from its real output — and
 * for real when the program is installed (skipped, plainly, when it is not).
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createSystemSpeech,
  espeakVoices,
  programsFor,
  sayVoices,
  system,
} from '../../src/api/speech/index.js';
import * as kit from './kit.js';

/** `espeak-ng --voices`, as version 1.51 prints it. */
const ESPEAK = `Pty Language       Age/Gender VoiceName          File                 Other Languages
 5  af              --/M      Afrikaans          gmw/af               
 2  en-gb           --/M      English_(Great_Britain) gmw/en               (en 2)
 2  en-us           --/M      English_(America)  gmw/en-US            (en 3)
 5  en-us           --/F      us-mbrola-1        mb/mb-us1            (en 8)
 5  fr-fr           --/M      French_(France)    roa/fr               (fr 5)
 5  variant         --/M      Storm              !v/Storm             (en-us 5)
`;
/** `say -v '?'`, as its manual shows it. */
const SAY = `Alex                en_US    # Most people recognize me by my voice.
Bad News            en_US    # The light you see at the end of the tunnel is a train.
Eddy (French (France)) fr_FR    # Bonjour, je m'appelle Eddy.
Thomas              fr_FR    # Bonjour, je m’appelle Thomas.
`;

describe('the voice of the operating system', () => {
  let box;
  let dir;
  /** @type {{ cmd: string, args: string[] }[]} */
  let ran;
  /** A process runner that plays the programs of one machine. */
  const machine = (/** @type {Record<string, string>} */ programs) => {
    ran = [];
    return async (/** @type {string} */ cmd, /** @type {string[]} */ args) => {
      ran.push({ cmd, args });
      if (!Object.hasOwn(programs, cmd))
        throw Object.assign(new Error('spawn'), { code: 'ENOENT' });
      const out = args[args.indexOf(cmd === 'say' ? '-o' : '-w') + 1];
      const listing = args.includes('--voices') || args.includes('?') || !out;
      if (cmd === 'powershell') {
        const script = Buffer.from(args.at(-1), 'base64').toString('utf16le');
        const wave = /SetOutputToWaveFile\('(.*?)'\)/.exec(script);
        if (wave) writeFileSync(wave[1], kit.toneWav(1.5));
        return { stdout: wave ? '' : programs[cmd], stderr: script };
      }
      if (!listing) writeFileSync(out, kit.toneWav(1.5));
      return {
        stdout: args.includes('--version') ? 'eSpeak NG text-to-speech: 1.51' : programs[cmd],
      };
    };
  };
  const engine = (/** @type {string} */ platform, /** @type {Record<string, string>} */ programs) =>
    createSystemSpeech({ run: /** @type {any} */ (machine(programs)), platform });
  const context = () => ({ dir: (dir = mkdtempSync(join(box.root, 'run-'))) });

  before(() => {
    box = kit.speechSandbox('speech-system');
  });
  after(() => box.cleanup());

  it('reads the voice lists the programs print', () => {
    assert.deepEqual(espeakVoices(ESPEAK), [
      { id: 'en-us', name: 'English (America)', language: 'en-us', gender: 'male' },
      { id: 'en-gb', name: 'English (Great Britain)', language: 'en-gb', gender: 'male' },
      { id: 'af', name: 'Afrikaans', language: 'af', gender: 'male' },
      { id: 'fr-fr', name: 'French (France)', language: 'fr-fr', gender: 'male' },
    ]);
    assert.deepEqual(sayVoices(SAY), [
      { id: 'Alex', name: 'Alex', language: 'en-US' },
      { id: 'Bad News', name: 'Bad News', language: 'en-US' },
      { id: 'Eddy (French (France))', name: 'Eddy (French (France))', language: 'fr-FR' },
      { id: 'Thomas', name: 'Thomas', language: 'fr-FR' },
    ]);
    assert.deepEqual(
      ['darwin', 'win32', 'linux'].map((os) => programsFor(os).map((one) => one.id)),
      [['say', 'espeak-ng'], ['windows', 'espeak-ng'], ['espeak-ng']],
    );
  });

  it('is not there on a machine without any of them', async () => {
    const none = await engine('linux', {}).state();
    assert.equal(none.available, false);
    assert.match(none.reason, /^This machine has no voice of its own/);
    await assert.rejects(
      engine('linux', {}).speak({ text: 'Hi.', voice: '', speed: 1 }, context()),
      {
        status: 503,
      },
    );
  });

  it('speaks with espeak-ng: a text file in, words a minute, a WAV out', async () => {
    const espeak = engine('linux', { 'espeak-ng': ESPEAK });
    const state = await espeak.state();
    assert.deepEqual(
      [state.available, state.model, state.detail, state.voices[0].id, state.timings],
      [true, 'eSpeak NG', 'eSpeak NG text-to-speech: 1.51', 'en-us', false],
    );
    const spoken = await espeak.speak(
      { text: 'Hello there.', voice: 'en-gb', speed: 1.2 },
      context(),
    );
    const { args } = ran.at(-1);
    assert.deepEqual(args, [
      ...['-v', 'en-gb', '-s', '210', '-w', join(dir, 'spoken.wav')],
      ...['-f', join(dir, 'text.txt')],
    ]);
    assert.equal(readFileSync(join(dir, 'text.txt'), 'utf8'), 'Hello there.');
    assert.deepEqual([spoken.file, spoken.words], [join(dir, 'said.wav'), null]);
    assert.equal(spoken.model, 'eSpeak NG — en-gb');
  });

  it('speaks with say on a Mac (written to its manual, not run)', async () => {
    const mac = engine('darwin', { say: SAY, 'espeak-ng': ESPEAK });
    assert.deepEqual((await mac.state()).voices[1], {
      id: 'Bad News',
      name: 'Bad News',
      language: 'en-US',
    });
    await mac.speak({ text: 'Hello.', voice: 'Bad News', speed: 0.5 }, context());
    assert.deepEqual(ran.at(-1), {
      cmd: 'say',
      args: [
        '-v',
        'Bad News',
        '-r',
        '88',
        '-o',
        join(dir, 'spoken.aiff'),
        '-f',
        join(dir, 'text.txt'),
      ],
    });
    await mac.speak({ text: 'Hello.', voice: '', speed: 1 }, context());
    assert.equal(ran.at(-1).args[0], '-r', 'no voice named: the one the system is set to');
  });

  it('speaks with Windows speech through PowerShell (written to its documentation, not run)', async () => {
    const pc = engine('win32', {
      powershell: 'Microsoft David Desktop|en-US|Male\r\nMicrosoft Zira|en-US|Female\r\n',
    });
    const state = await pc.state();
    assert.deepEqual(state.voices, [
      {
        id: 'Microsoft David Desktop',
        name: 'Microsoft David Desktop',
        language: 'en-US',
        gender: 'male',
      },
      { id: 'Microsoft Zira', name: 'Microsoft Zira', language: 'en-US', gender: 'female' },
    ]);
    await pc.speak({ text: 'It’s here.', voice: "O'Neil's voice", speed: 2 }, context());
    const { cmd, args } = ran.at(-1);
    assert.deepEqual(
      [cmd, args.slice(0, 3)],
      ['powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand']],
    );
    const script = Buffer.from(args[3], 'base64').toString('utf16le');
    assert.match(script, /\$s\.SelectVoice\('O''Neil''s voice'\); \$s\.Rate = 6; /);
    assert.ok(script.includes(`$s.SetOutputToWaveFile('${join(dir, 'spoken.wav')}')`));
    assert.ok(
      script.includes(`ReadAllText('${join(dir, 'text.txt')}', [System.Text.Encoding]::UTF8)`),
    );
    assert.equal(
      readFileSync(join(dir, 'text.txt'), 'utf8'),
      'It’s here.',
      'the text never passes a command line',
    );
  });

  const installed = spawnSync('espeak-ng', ['--version']).status === 0;
  it(
    'speaks for real with the espeak-ng of this machine',
    { skip: !installed && 'espeak-ng is not installed here' },
    async () => {
      const state = await system.state({ fresh: true });
      assert.equal(state.available, true, state.reason);
      assert.match(state.detail, /^eSpeak NG text-to-speech: \d/);
      assert.ok(state.voices.length > 20 && state.voices[0].id === 'en-us');
      const spoken = await system.speak(
        { text: 'Every edit starts with a cut.', voice: 'en-us', speed: 1 },
        context(),
      );
      const probe = [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        spoken.file,
      ];
      const seconds = Number(execFileSync('ffprobe', probe, { encoding: 'utf8' }));
      assert.ok(seconds > 1 && seconds < 4, `${seconds} s`);
    },
  );
});
