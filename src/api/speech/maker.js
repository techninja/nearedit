/**
 * Narration as a kind of generated clip: how its engine is chosen, and
 * what stands in for it — the entry `speech` of the generate framework's
 * makers (`src/api/generate/kinds.js`). A speech engine becomes a
 * `Backend` here: it speaks the text into the run's folder, and the words
 * are timed and handed back as the take's sidecar. The stand-in is silence
 * of the length the text takes at a reading speed, with its words where
 * they are expected. Contract: docs/app-spec/SPEECH.md.
 * @module api/speech/maker
 */

import { join } from 'node:path';
import { readPreset } from '#utils/generate/index.js';
import { estimateSpeech, spreadWords } from '#utils/generate/speech.js';
import { chooseEngine, resolveVoice } from './choose.js';
import { writeSilence } from './sound.js';
import { timeWords, transcriptPatch } from './words.js';

/** @typedef {import('../generate/backends/types.js').Backend} Backend */
/** @typedef {import('../generate/presets.js').Loaded} Loaded */
/** @typedef {import('./engines/types.js').Engine} Engine */

/** Version of the stand-in: raise it when the same text gives another silence. */
export const SILENCE_VERSION = 1;

/**
 * What takes the place of a preset for speech: the engine's name, what a
 * credit says of it, and the revision a key is made on.
 * @param {string} id
 * @param {string} name
 * @param {string} revision
 * @param {{ model?: string, license?: string }} [credit]
 * @returns {Loaded}
 */
function speechLoaded(id, name, revision, { model = '', license = '' } = {}) {
  const header = { id, name, kind: 'image', backend: 'command', model, license };
  const { preset } = readPreset(header);
  return { preset, workflow: null, revision, origin: 'builtin', folder: '', problems: [] };
}

/**
 * A speech engine as a generator of the generate framework.
 * @param {Engine} engine
 * @param {string} voice - The voice it speaks in; '' is its own default
 * @param {string} [language] - Of that voice, when the engine says
 * @returns {Backend}
 */
export function speechBackend(engine, voice, language = '') {
  return {
    ...{ id: engine.id, name: engine.name, setting: engine.setting },
    async available(options) {
      const { available, reason, detail, model, license } = await engine.state(options);
      return { available, reason, detail, makes: available ? ['speech'] : [], model, license };
    },
    async run(request, { dir, signal, onProgress }) {
      const { text, speed } = request.description;
      // The engine's share of the bar: the words are timed in what is left.
      const spoken = await engine.speak(
        { text, voice, speed },
        { dir, signal, onProgress: (fraction, message) => onProgress(fraction * 0.9, message) },
      );
      if (!spoken.words) onProgress(0.9, 'Timing the words');
      const spokenIn = spoken.language || language;
      const timed = await timeWords(text, spoken, {
        engine: engine.id,
        language: spokenIn,
        signal,
      });
      const note = [spoken.note, timed.note].filter(Boolean).join('. ');
      return {
        ...{ file: spoken.file, model: spoken.model, license: spoken.license, note },
        sidecar: transcriptPatch(timed, spokenIn),
      };
    },
  };
}

/** @type {Backend} The stand-in: silence as long as the text would take */
export const silence = {
  ...{ id: 'standin', name: 'Silence of the right length', setting: '' },
  async available() {
    return { available: true, reason: '', detail: 'Written by NearEdit itself', makes: ['speech'] };
  },
  async run(request, { dir }) {
    const { text, speed } = request.description;
    const seconds = estimateSpeech(text, speed);
    const file = writeSilence(join(dir, 'silence.wav'), seconds);
    const timed = { words: spreadWords(text, seconds), provider: 'estimate', note: '' };
    return { file, sidecar: transcriptPatch(timed) };
  },
};

/** @type {import('../generate/kinds.js').Maker} */
export const speechMaker = {
  async choose(description) {
    const chosen = await chooseEngine(description.engine);
    const voice = resolveVoice(chosen, description.voice);
    const { engine, state } = chosen;
    // A clip that names no voice gets the default: which one that was is part of its key.
    const revision = description.voice ? state.revision : `${state.revision}/${voice || 'default'}`;
    const language = state.voices.find((one) => one.id === voice)?.language || '';
    return {
      loaded: speechLoaded(engine.id, engine.name, revision, state),
      backend: speechBackend(engine, voice, language),
    };
  },
  standin: () => ({
    loaded: speechLoaded('standin', 'Silence', `silence-${SILENCE_VERSION}`),
    backend: silence,
  }),
};
