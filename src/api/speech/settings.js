/**
 * Speech settings: the shared server config plus the few knobs only the
 * speech engines need. All are documented in docs/app-spec/CONFIGURATION.md.
 * @module api/speech/settings
 */

import { getConfig } from '../lib/config.js';

/**
 * Read the configuration at use time (tests change the environment).
 * @returns {ReturnType<typeof getConfig>['speech'] & { dataDir: string, voices: string,
 *   voice: string, threads: number }}
 */
export function getSpeechSettings() {
  const env = process.env;
  const { speech, dataDir } = getConfig();
  return {
    ...speech,
    dataDir,
    // kokoro: the voices file, when it is not beside the model
    voices: env.SPEECH_VOICES || '',
    // The voice a clip that names none gets; '' is the engine's first
    voice: env.SPEECH_VOICE || '',
    // kokoro: processor threads the model may use; 0 is all of them
    threads: Math.max(0, parseInt(env.SPEECH_THREADS || '', 10) || 0),
  };
}

/** @typedef {ReturnType<typeof getSpeechSettings>} SpeechSettings */
