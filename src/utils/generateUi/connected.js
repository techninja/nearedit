/**
 * What is connected that can generate? Asked once, when somebody first
 * needs to know, and remembered in `generateUi.connected` for everyone who
 * shows it — the Create tab, the inspector, the export dialog. A person
 * asks again with "Check again" (the server then asks every generator
 * anew). Contracts: docs/app-spec/GENERATE.md § Server (`GET
 * /generate/status`), SPEECH.md § Server (`/speech/status`, `/speech/voices`).
 * @module utils/generateUi/connected
 */

import { api } from '#utils/api/http.js';
import { NO_SPEECH, UNKNOWN, generateUi } from './state.js';

/** @typedef {import('./state.js').Connected} Connected */
/** @typedef {import('./state.js').SpeechStatus} SpeechStatus */

/** What a server without the narration routes is said to lack. */
export const NO_NARRATION = 'This NearEdit server has no narration from text';

/** @type {Promise<Connected>|null} */
let asking = null;
/** The first, unasked-for question was put: a server that cannot be reached is not asked on. */
let tried = false;

/**
 * @param {any} list
 * @returns {SpeechStatus['voices']} The voices that have an id
 */
const voicesOf = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((voice) => voice && typeof voice.id === 'string' && voice.id)
    .map(({ id, name, language }) => ({
      ...{ id, name: String(name || id), language: String(language || '') },
    }));

/**
 * What can narrate. A server that does not know the routes simply cannot.
 * @param {boolean} fresh
 * @returns {Promise<SpeechStatus>}
 */
async function readSpeech(fresh) {
  try {
    const status = await api(`/speech/status${fresh ? '?fresh' : ''}`);
    const available = status?.available === true;
    const listed = available ? await api('/speech/voices') : null;
    const engines = (Array.isArray(status?.engines) ? status.engines : []).map(
      (/** @type {any} */ engine) => ({
        ...{ id: String(engine.id || ''), name: String(engine.name || engine.id || '') },
        ...{ available: engine.available === true, reason: String(engine.reason || '') },
        detail: String(engine.detail || ''),
      }),
    );
    return {
      ...{ available, engine: String(status?.engine || ''), engines },
      ...{ reason: String(status?.reason || ''), voices: voicesOf(listed?.voices) },
      voice: String(listed?.default || status?.voice || ''),
    };
  } catch (err) {
    const missing = /** @type {any} */ (err)?.status === 404;
    return { ...NO_SPEECH, reason: missing ? NO_NARRATION : String(err?.message || err) };
  }
}

/**
 * @param {boolean} fresh
 * @returns {Promise<Connected>}
 */
async function readServer(fresh) {
  const [status, speech] = await Promise.all([
    api(`/generate/status${fresh ? '?fresh' : ''}`),
    readSpeech(fresh),
  ]);
  return {
    ...{ known: true, checking: false, error: '' },
    backends: Array.isArray(status?.backends) ? status.backends : [],
    presets: Array.isArray(status?.presets) ? status.presets : [],
    defaults: {
      image: String(status?.defaults?.image || ''),
      video: String(status?.defaults?.video || ''),
    },
    speech,
  };
}

/**
 * Ask the server what is connected; everyone watching `generateUi` sees
 * the answer. Questions asked at the same time share one.
 * @param {boolean} [fresh] - Have the server ask every generator again
 * @returns {Promise<Connected>} Never rejects: a server that cannot be
 *   asked answers `known: false` with the `error`
 */
export function checkConnected(fresh = false) {
  if (asking) return asking;
  generateUi.set(({ connected }) => ({ connected: { ...connected, checking: true } }));
  asking = readServer(fresh)
    .catch((err) => ({ ...UNKNOWN, error: String(err?.message || err) }))
    .then((connected) => {
      asking = null;
      generateUi.set({ connected });
      return connected;
    });
  return asking;
}

/**
 * What is connected, asking the first time.
 * @returns {Promise<Connected>}
 */
export function connected() {
  const known = generateUi.get().connected;
  return known.known ? Promise.resolve(known) : checkConnected();
}

/** Make sure the question was asked once — for a view that says what is connected. */
export function ensureConnected() {
  if (tried || generateUi.get().connected.known) return;
  tried = true;
  checkConnected();
}

/** Forget the answer (tests). */
export function resetConnected() {
  tried = false;
  asking = null;
  generateUi.set({ connected: UNKNOWN });
}
