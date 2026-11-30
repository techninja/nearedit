/**
 * Transcription provider config, extracted from config.js to keep it under
 * the 150-line limit. Contract: docs/app-spec/INTELLIGENCE.md § Transcription.
 * @module api/lib/configTranscription
 */

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {number} port
 * @returns {import('./config.js').ProviderConfig & {
 *   language: string, whisperCppBin: string, whisperCppModelPath: string,
 *   python: string, sshHost: string, sshCommand: string, publicUrl: string
 * }}
 */
export function transcriptionConfig(env, port) {
  return {
    // auto | whisper-cpp | faster-whisper | openai | ssh | none
    provider: env.TRANSCRIBE_PROVIDER || 'auto',
    url: env.TRANSCRIBE_URL || '',
    model: env.WHISPER_MODEL || 'base',
    apiKey: env.TRANSCRIBE_API_KEY || '',
    language: env.TRANSCRIBE_LANGUAGE || '',
    whisperCppBin: env.WHISPER_CPP_BIN || 'whisper-cli',
    whisperCppModelPath: env.WHISPER_CPP_MODEL_PATH || '',
    python: env.FASTER_WHISPER_PYTHON || 'python3',
    sshHost: env.HYDRA_HOST || '',
    sshCommand: env.TRANSCRIBE_SSH_COMMAND || '',
    publicUrl: env.SERVER_HOST ? `http://${env.SERVER_HOST}:${port}` : '',
  };
}
