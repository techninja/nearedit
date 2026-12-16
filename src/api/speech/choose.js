/**
 * Which engine speaks: the one a clip names; otherwise the one
 * `SPEECH_PROVIDER` names; otherwise — `auto` — the first that is ready,
 * the built-in one first. And which voice: the one asked for when the
 * engine has it, otherwise `SPEECH_VOICE`, otherwise the engine's first.
 * Contract: docs/app-spec/SPEECH.md § Engines.
 * @module api/speech/choose
 */

import { HttpError } from '../lib/httpErrors.js';
import { command } from './engines/command.js';
import { kokoro } from './engines/kokoro.js';
import { openai } from './engines/openai.js';
import { system } from './engines/system.js';
import { getSpeechSettings } from './settings.js';

/** @typedef {import('./engines/types.js').Engine} Engine */
/** @typedef {import('./engines/types.js').EngineState} EngineState */
/** @typedef {{ engine: Engine, state: EngineState }} Chosen */

/** @type {Readonly<Record<string, Engine>>} In the order `auto` tries them */
export const ENGINES = Object.freeze({ kokoro, openai, system, command });

/** What `SPEECH_PROVIDER=none` says. */
export const OFF = 'Speech is switched off (SPEECH_PROVIDER=none)';

/**
 * The state of every engine, asked at once.
 * @param {{ fresh?: boolean }} [options]
 * @param {Record<string, Engine>} [engines] - For tests
 * @returns {Promise<Chosen[]>} In the order `auto` tries them
 */
export async function engineStates({ fresh = false } = {}, engines = ENGINES) {
  return Promise.all(
    Object.values(engines).map(async (engine) => ({
      engine,
      state: await engine.state({ fresh }),
    })),
  );
}

/**
 * The engine for a request.
 * @param {string} [named] - What the clip asks for; '' follows `SPEECH_PROVIDER`
 * @param {Record<string, Engine>} [engines] - For tests
 * @returns {Promise<Chosen>}
 * @throws {HttpError} 422 for an engine that does not exist; 503, with the
 *   reason, when the one asked for — or every one — is not ready
 */
export async function chooseEngine(named = '', engines = ENGINES) {
  const configured = getSpeechSettings().provider.trim().toLowerCase() || 'auto';
  const wanted = named || configured;
  if (wanted === 'none') throw new HttpError(503, OFF);
  if (wanted !== 'auto') {
    const engine = Object.hasOwn(engines, wanted) ? engines[wanted] : null;
    if (!engine) {
      const known = Object.keys(engines).join(', ');
      const where = named ? 'generate.engine' : 'SPEECH_PROVIDER';
      throw new HttpError(422, `There is no speech engine called “${wanted}” (${where}): ${known}`);
    }
    const state = await engine.state();
    if (!state.available) throw new HttpError(503, state.reason);
    return { engine, state };
  }
  const all = await engineStates({}, engines);
  const ready = all.find(({ state }) => state.available);
  if (ready) return ready;
  throw new HttpError(503, `No speech engine is ready. ${all[0].state.reason}`, {
    detail: all.map(({ engine, state }) => `${engine.id}: ${state.reason}`).join(' | '),
  });
}

/**
 * The voice a request is spoken in.
 * @param {Chosen} chosen
 * @param {string} [asked] - What the clip names; '' for none
 * @returns {string} A voice of the engine; '' when the engine lists none and
 *   nothing was asked — it then speaks in its own default voice, or says
 *   that it needs one
 * @throws {HttpError} 422 for a voice the engine does not have
 */
export function resolveVoice({ engine, state }, asked = '') {
  const ids = state.voices.map((voice) => voice.id);
  const has = (/** @type {string} */ id) => !ids.length || ids.includes(id);
  if (asked) {
    if (has(asked)) return asked;
    const some = ids.slice(0, 6).join(', ');
    throw new HttpError(422, `“${asked}” is not a voice of ${engine.name}`, {
      fields: { 'generate.voice': `One of its ${ids.length} voices: ${some}…` },
    });
  }
  const preferred = getSpeechSettings().voice.trim();
  return preferred && has(preferred) ? preferred : ids[0] || '';
}
