/**
 * Narration from text on the server: speech engines behind one interface,
 * the choice among them, the timing of the words, and the entry that makes
 * `speech` a kind of generated clip. Contract: docs/app-spec/SPEECH.md.
 *
 *   speechStatus({ fresh? }) → { available, engine, reason, voice, engines, … }
 *   speechVoices(engine?) → { available, engine, voices: [{ id, name, language }], default }
 *   voiceSample({ voice, engine?, speed? }) → { file, cached, engine, voice, text }
 *   chooseEngine(named?) → { engine, state }       resolveVoice(chosen, asked?)
 *   speechMaker → `MAKERS.speech` of the generate framework
 *   timeWords(text, spoken, { engine, language }) → { words, provider, note }
 *   alignHeard(typed, heard, duration) → words | null
 *
 * @module api/speech
 */

export { alignHeard, commonWords } from './align.js';
export { ENGINES, chooseEngine, engineStates, resolveVoice } from './choose.js';
export { command, probeSpeechCommand } from './engines/command.js';
export { kokoro, probeKokoro } from './engines/kokoro.js';
export { MODEL_FILE, VOICES_FILE, WORKER_SCRIPT, kokoroFiles } from './engines/kokoroFiles.js';
export { kokoroVoice, kokoroVoices } from './engines/kokoroVoices.js';
export { createOpenAiSpeech, listedVoices, openai } from './engines/openai.js';
export { createSystemSpeech, programsFor, system } from './engines/system.js';
export { espeakVoices, sayVoices } from './engines/systemPrograms.js';
export { silence, speechBackend, speechMaker } from './maker.js';
export { sampleLine, voiceSample } from './sample.js';
export { getSpeechSettings } from './settings.js';
export { toWav, writeSilence } from './sound.js';
export { speechStatus, speechVoices } from './status.js';
export { listen, ownWords, timeWords, transcriptPatch } from './words.js';
