/**
 * The voices operating systems bring: `espeak-ng` (Linux, and anywhere it
 * is installed), `say` (macOS) and Windows speech (`System.Speech`, through
 * PowerShell). Each is asked which voices it has, and told to read a text
 * file into a sound file. Only `espeak-ng` could be run where this was
 * written; `say` and Windows speech follow their documentation and are
 * marked so (`ran: false`). Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/engines/systemPrograms
 */

import { join } from 'node:path';

/** @typedef {import('./types.js').Voice} Voice */
/** @typedef {typeof import('../../lib/ffmpeg.js').run} Run */
/**
 * @typedef {Object} SystemProgram
 * @property {string} id
 * @property {string} name - For messages and credits
 * @property {boolean} ran - It was run for real where NearEdit was built
 * @property {(run: Run) => Promise<{ detail: string, voices: Voice[] }>} find -
 *   Rejects when the program is not on this machine
 * @property {(asked: { voice: string, speed: number, text: string, dir: string },
 *   run: Run, signal?: AbortSignal) => Promise<string>} speak - `text` is a
 *   UTF-8 file; resolves with the sound file it wrote into `dir`
 */

/** Words a minute both `say` and `espeak-ng` speak at when nobody says otherwise. */
const WORDS_A_MINUTE = 175;
const QUICK = { timeout: 15_000 };

/**
 * `espeak-ng --voices`: a table — `Pty Language Age/Gender VoiceName File Other`.
 * @param {string} table
 * @returns {Voice[]} English first; MBROLA voices and variants left out
 */
export function espeakVoices(table) {
  const voices = table.split('\n').flatMap((line) => {
    const row = /^\s*\d+\s+(\S+)\s+\S*\/([MF-])\s+(\S+)\s+(\S+)/.exec(line);
    if (!row || /^(mb|!v)\//.test(row[4])) return [];
    const gender = /** @type {Voice['gender']} */ ({ M: 'male', F: 'female' }[row[2]] || '');
    return [{ id: row[1], name: row[3].replace(/_/g, ' '), language: row[1], gender }];
  });
  const rank = (/** @type {Voice} */ voice) =>
    voice.id === 'en-us' ? 0 : voice.id.startsWith('en') ? 1 : 2;
  return voices.sort((a, b) => rank(a) - rank(b));
}

/**
 * `say -v '?'`: a line a voice — `Name    en_US    # A sentence it says`.
 * @param {string} list
 * @returns {Voice[]}
 */
export function sayVoices(list) {
  return list.split('\n').flatMap((line) => {
    const row = /^(.+?)\s+([a-z]{2,3}[_-][A-Za-z0-9]+)\s+#/.exec(line);
    return row ? [{ id: row[1], name: row[1], language: row[2].replace('_', '-') }] : [];
  });
}

/** @type {SystemProgram} */
export const espeak = {
  ...{ id: 'espeak-ng', name: 'eSpeak NG', ran: true },
  async find(run) {
    const version = await run('espeak-ng', ['--version'], QUICK);
    const { stdout } = await run('espeak-ng', ['--voices'], QUICK);
    return { detail: version.stdout.trim().split('\n')[0], voices: espeakVoices(stdout) };
  },
  async speak({ voice, speed, text, dir }, run, signal) {
    const out = join(dir, 'spoken.wav');
    const rate = String(Math.round(WORDS_A_MINUTE * speed));
    await run('espeak-ng', ['-v', voice || 'en-us', '-s', rate, '-w', out, '-f', text], { signal });
    return out;
  },
};

/** @type {SystemProgram} */
export const say = {
  ...{ id: 'say', name: 'macOS say', ran: false },
  async find(run) {
    const { stdout } = await run('say', ['-v', '?'], QUICK);
    return { detail: 'say (macOS)', voices: sayVoices(stdout) };
  },
  async speak({ voice, speed, text, dir }, run, signal) {
    const out = join(dir, 'spoken.aiff');
    const rate = ['-r', String(Math.round(WORDS_A_MINUTE * speed))];
    await run('say', [...(voice ? ['-v', voice] : []), ...rate, '-o', out, '-f', text], { signal });
    return out;
  },
};

/** @param {string} value @returns {string} As a PowerShell string in single quotes */
const quoted = (value) => `'${value.replace(/'/g, "''")}'`;
/** @param {string} script @returns {string[]} PowerShell's arguments for a script, no quoting in the way */
const powershell = (script) => [
  ...['-NoProfile', '-NonInteractive', '-EncodedCommand'],
  Buffer.from(script, 'utf16le').toString('base64'),
];
const SYNTH =
  'Add-Type -AssemblyName System.Speech; ' +
  '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ';

/** @type {SystemProgram} */
export const windows = {
  ...{ id: 'windows', name: 'Windows speech', ran: false },
  async find(run) {
    const each = '$v = $_.VoiceInfo; "$($v.Name)|$($v.Culture.Name)|$($v.Gender)"';
    const list = `${SYNTH}$s.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { ${each} }`;
    const { stdout } = await run('powershell', powershell(list), QUICK);
    const voices = stdout.split(/\r?\n/).flatMap((/** @type {string} */ line) => {
      const [id, language = '', sex = ''] = line.trim().split('|');
      const gender = /** @type {Voice['gender']} */ (
        { male: 'male', female: 'female' }[sex.toLowerCase()] || ''
      );
      return id ? [{ id, name: id, language, gender }] : [];
    });
    return { detail: 'System.Speech (Windows)', voices };
  },
  async speak({ voice, speed, text, dir }, run, signal) {
    const out = join(dir, 'spoken.wav');
    // The rate is a step from -10 to 10; a voice takes ten steps for about three times the speed.
    const rate = Math.max(-10, Math.min(10, Math.round((10 * Math.log(speed)) / Math.log(3))));
    const script =
      SYNTH +
      (voice ? `$s.SelectVoice(${quoted(voice)}); ` : '') +
      `$s.Rate = ${rate}; $s.SetOutputToWaveFile(${quoted(out)}); ` +
      `$s.Speak([System.IO.File]::ReadAllText(${quoted(text)}, [System.Text.Encoding]::UTF8)); ` +
      '$s.Dispose()';
    await run('powershell', powershell(script), { signal });
    return out;
  },
};
