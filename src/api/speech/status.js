/**
 * What `GET /speech/status` and `GET /speech/voices` answer: which engine
 * would speak, what is missing when none would — and how to get it — and
 * the voices to choose from. Contract: docs/app-spec/SPEECH.md § Server.
 * @module api/speech/status
 */

import { HttpError } from '../lib/httpErrors.js';
import { ENGINES, OFF, chooseEngine, engineStates, resolveVoice } from './choose.js';
import { getSpeechSettings } from './settings.js';

/**
 * @typedef {Object} SpeechStatus
 * @property {boolean} available - Something can speak
 * @property {string} engine - The engine a clip that names none gets; '' when none is ready
 * @property {string} reason - Why not, and what to do; '' when available
 * @property {string} detail - What was found
 * @property {string} model - What a credit will name
 * @property {string} license
 * @property {boolean} timings - The engine times the words itself
 * @property {string} voice - The voice a clip that names none gets
 * @property {string} provider - `SPEECH_PROVIDER` as it is set
 * @property {{ id: string, name: string, setting: string, available: boolean, reason: string,
 *   detail: string, voices: number, timings: boolean }[]} engines - Every engine there is
 */

/**
 * @param {{ fresh?: boolean }} [options] - `fresh`: ask every engine again
 * @returns {Promise<SpeechStatus>}
 */
export async function speechStatus({ fresh = false } = {}) {
  const provider = getSpeechSettings().provider.trim().toLowerCase() || 'auto';
  const all = await engineStates({ fresh });
  const engines = all.map(({ engine, state }) => {
    const { id, name, setting } = engine;
    const { available, reason, detail, voices, timings } = state;
    return { id, name, setting, available, reason, detail, voices: voices.length, timings };
  });
  const none = { model: '', license: '', timings: false, voice: '' };
  const off = (/** @type {string} */ reason) => ({
    ...{ available: false, engine: '', reason, detail: '', ...none, provider, engines },
  });
  if (provider === 'none') return off(OFF);
  const wanted = provider === 'auto' ? all.find(({ state }) => state.available) : null;
  const named = all.find(({ engine }) => engine.id === provider);
  const chosen = wanted || named;
  if (!chosen) {
    const known = Object.keys(ENGINES).join(', ');
    return off(
      provider === 'auto'
        ? `No speech engine is ready. ${all[0].state.reason}`
        : `There is no speech engine called “${provider}” (SPEECH_PROVIDER): ${known}`,
    );
  }
  const { engine, state } = chosen;
  if (!state.available) return off(state.reason);
  const { detail, model, license, timings } = state;
  return {
    ...{ available: true, engine: engine.id, reason: '', detail, model, license, timings },
    ...{ voice: resolveVoice(chosen), provider, engines },
  };
}

/**
 * The voices of an engine.
 * @param {string} [named] - An engine; '' is the one in use
 * @returns {Promise<{ available: boolean, engine: string, voices:
 *   import('./engines/types.js').Voice[], default: string, reason: string }>}
 *   Without an engine that is ready: no voices, and the reason
 * @throws {HttpError} 422 for an engine that does not exist
 */
export async function speechVoices(named = '') {
  try {
    const chosen = await chooseEngine(named);
    const { engine, state } = chosen;
    const preferred = resolveVoice(chosen);
    return {
      ...{ available: true, engine: engine.id, voices: state.voices },
      ...{ default: preferred, reason: '' },
    };
  } catch (err) {
    if (!(err instanceof HttpError) || err.status !== 503) throw err;
    return { available: false, engine: '', voices: [], default: '', reason: err.message };
  }
}
