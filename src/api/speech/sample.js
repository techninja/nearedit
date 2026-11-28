/**
 * A voice heard before it is chosen: a short line spoken by one voice,
 * made once and kept in the data folder — `<data>/speech/samples/` — until
 * the engine or its model changes. One is made at a time.
 * Contract: docs/app-spec/SPEECH.md § Server, `POST /speech/sample`.
 * @module api/speech/sample
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chooseEngine, resolveVoice } from './choose.js';
import { getSpeechSettings } from './settings.js';

/** What a voice says of itself, by the language it speaks. */
const LINES = Object.freeze({
  en: 'Every edit starts with a cut. This is how your narration would sound.',
  es: 'Cada edición empieza con un corte. Así sonaría tu narración.',
  fr: 'Chaque montage commence par une coupe. Voici comment sonnerait votre narration.',
  hi: 'हर संपादन एक कट से शुरू होता है। आपका वर्णन ऐसा सुनाई देगा।',
  it: 'Ogni montaggio comincia con un taglio. Così suonerebbe la tua narrazione.',
  pt: 'Toda edição começa com um corte. Assim soaria a sua narração.',
});

/** @type {Map<string, Promise<string>>} Samples being made, by file */
const making = new Map();
/** @type {Promise<unknown>} The sample before this one: they are made in turn */
let turn = Promise.resolve();

/**
 * @param {string} [language] - "fr-FR"
 * @returns {string} The line a voice of that language says
 */
export function sampleLine(language = '') {
  const code = /** @type {keyof typeof LINES} */ (language.toLowerCase().split('-')[0]);
  return LINES[code] || LINES.en;
}

/**
 * The sample of a voice: the file that is there, or a new one.
 * @param {Object} asked
 * @param {string} [asked.voice] - '' is the voice a clip without one gets
 * @param {string} [asked.engine] - '' is the engine in use
 * @param {number} [asked.speed=1]
 * @returns {Promise<{ file: string, cached: boolean, engine: string, voice: string, text: string }>}
 * @throws {import('../lib/httpErrors.js').HttpError} 422 for a voice or an
 *   engine that does not exist, 503 when nothing can speak
 */
export async function voiceSample({ voice: asked = '', engine: named = '', speed = 1 }) {
  const chosen = await chooseEngine(named);
  const { engine, state } = chosen;
  const voice = resolveVoice(chosen, asked);
  const pace = Math.min(2, Math.max(0.5, Number.isFinite(speed) ? speed : 1));
  const text = sampleLine(state.voices.find((one) => one.id === voice)?.language);
  const digest = createHash('sha256')
    .update([engine.id, state.revision, voice, pace, text].join('\n'))
    .digest('hex')
    .slice(0, 16);
  const folder = join(getSpeechSettings().dataDir, 'speech', 'samples');
  const safe = (voice || 'default').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 40);
  const file = join(folder, `${engine.id}-${safe}-${digest}.wav`);
  const found = { file, engine: engine.id, voice, text };
  if (existsSync(file)) return { ...found, cached: true };
  if (!making.has(file)) {
    const make = async () => {
      mkdirSync(folder, { recursive: true });
      const dir = mkdtempSync(join(folder, '.work-'));
      try {
        const spoken = await engine.speak({ text, voice, speed: pace }, { dir });
        renameSync(spoken.file, file);
        return file;
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };
    const made = turn.then(make, make);
    turn = made.catch(() => {});
    making.set(
      file,
      made.finally(() => making.delete(file)),
    );
  }
  await making.get(file);
  return { ...found, cached: false };
}
