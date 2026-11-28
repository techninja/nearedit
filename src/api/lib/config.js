/**
 * Server configuration — every environment variable is read here, once.
 * Call getConfig() at use time (not import time) so tests can override env.
 * All variables are documented in docs/app-spec/CONFIGURATION.md.
 * @module api/lib/config
 */

import { resolve } from 'node:path';
import { homedir } from 'node:os';

/**
 * Split a newline/comma/colon-free list of absolute paths.
 * @param {string|undefined} raw
 * @returns {string[]}
 */
function pathList(raw) {
  return (raw || '')
    .split(/[\n,]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => resolve(p));
}

/**
 * @typedef {Object} ProviderConfig
 * @property {string} provider - Provider key, 'none' disables the feature
 * @property {string} url - Base URL of the service (HTTP providers)
 * @property {string} model
 * @property {string} apiKey
 */

/**
 * Build the config object from the current environment.
 * @returns {{
 *   port: number, host: string, auth: { user: string, password: string },
 *   dataDir: string, rendersDir: string, previewsDir: string,
 *   transcodeDir: string, devMediaDir: string, registryPath: string,
 *   kitsDir: string, themesDir: string,
 *   globalMediaPaths: string[], browseRoots: string[],
 *   llm: ProviderConfig, vision: ProviderConfig,
 *   transcription: ProviderConfig & { language: string, whisperCppBin: string,
 *     whisperCppModelPath: string, python: string, sshHost: string, sshCommand: string,
 *     publicUrl: string },
 *   jobs: { renderConcurrency: number, analysisConcurrency: number, webConcurrency: number,
 *     musicConcurrency: number, cutoutConcurrency: number },
 *   web: { browser: string, allow: string, noSandbox: boolean },
 *   cutout: { python: string, model: string, command: string },
 *   stock: { userAgent: string, unsplashKey: string, unsplashApp: string, pexelsKey: string,
 *     proxy: string, noProxy: string },
 *   generate: { comfyuiUrl: string, ollamaUrl: string, ollamaModel: string, command: string,
 *     workflowsDir: string },
 *   speech: ProviderConfig & { python: string, command: string },
 * }}
 */
export function getConfig() {
  const env = process.env;
  const dataDir = resolve(env.NEAREDIT_DATA_DIR || resolve(process.cwd(), 'data'));
  const ollamaUrl = env.OLLAMA_URL || 'http://127.0.0.1:11434';
  const port = parseInt(env.PORT || '', 10) || 3000;
  return {
    port,
    host: env.HOST || '', // empty = every interface, so phones on the LAN can connect
    auth: { user: env.NEAREDIT_USER || 'nearedit', password: env.NEAREDIT_PASSWORD || '' },
    dataDir,
    rendersDir: resolve(dataDir, 'renders'),
    previewsDir: resolve(dataDir, 'previews'),
    transcodeDir: resolve(dataDir, 'transcode'),
    registryPath: resolve(dataDir, 'registry.json'),
    // The library of brand kits: one folder a kit (BRAND-API.md § Storage)
    kitsDir: resolve(env.NEAREDIT_KITS_DIR || resolve(dataDir, 'kits')),
    // The library of colour themes: one Design Tokens file a theme (THEMES.md § The library)
    themesDir: resolve(env.NEAREDIT_THEMES_DIR || resolve(dataDir, 'themes')),
    devMediaDir: resolve(env.NEAREDIT_MEDIA_DIR || resolve(process.cwd(), 'media')),
    globalMediaPaths: pathList(env.GLOBAL_MEDIA_PATHS),
    browseRoots: pathList(env.BROWSE_ROOTS).length ? pathList(env.BROWSE_ROOTS) : [homedir()],
    llm: {
      provider: env.LLM_PROVIDER || 'ollama', // ollama | openai | none
      url: env.LLM_URL || ollamaUrl,
      model: env.LLM_MODEL || env.OLLAMA_MODEL || 'qwen3:14b',
      apiKey: env.LLM_API_KEY || '',
    },
    vision: {
      provider: env.VISION_PROVIDER || 'ollama', // ollama | openai | none
      url: env.VISION_URL || ollamaUrl,
      model: env.VISION_MODEL || 'llava:7b',
      apiKey: env.VISION_API_KEY || '',
    },
    transcription: {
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
    },
    jobs: {
      renderConcurrency: parseInt(env.RENDER_CONCURRENCY || '', 10) || 1,
      analysisConcurrency: parseInt(env.ANALYSIS_CONCURRENCY || '', 10) || 1,
      webConcurrency: parseInt(env.WEB_CAPTURE_CONCURRENCY || '', 10) || 1,
      // Songs rendered at once, each in a thread of its own (MUSIC.md § Server)
      musicConcurrency: parseInt(env.MUSIC_RENDER_CONCURRENCY || '', 10) || 2,
      cutoutConcurrency: parseInt(env.CUTOUT_CONCURRENCY || '', 10) || 1,
    },
    // Web clips: the recording browser and what it may reach (WEBCLIP.md § Server)
    web: {
      browser: env.WEB_CAPTURE_BROWSER || '',
      allow: env.WEB_CAPTURE_ALLOW || '',
      noSandbox: env.WEB_CAPTURE_NO_SANDBOX === '1',
    },
    // Person cutout: the matte worker's Python and model, or a program of one's own
    // (CUTOUT.md § The matte model). `model` is '' when unset: provider.js looks for it.
    cutout: {
      python: env.CUTOUT_PYTHON || env.FASTER_WHISPER_PYTHON || 'python3',
      model: env.CUTOUT_MODEL || '',
      command: env.CUTOUT_COMMAND || '',
    },
    // Found pictures: how NearEdit names itself to providers, and the user's own keys (STOCK.md)
    stock: {
      userAgent: env.STOCK_USER_AGENT || '',
      unsplashKey: env.UNSPLASH_ACCESS_KEY || '',
      unsplashApp: env.UNSPLASH_APP_NAME || 'nearedit',
      pexelsKey: env.PEXELS_API_KEY || '',
      proxy: env.HTTPS_PROXY || env.https_proxy || '',
      noProxy: env.NO_PROXY || env.no_proxy || '',
    },
    // Generated clips: the generators the user runs themselves, and their presets (GENERATE.md)
    generate: {
      comfyuiUrl: env.COMFYUI_URL || '',
      ollamaUrl,
      ollamaModel: env.OLLAMA_IMAGE_MODEL || '',
      command: env.GENERATE_COMMAND || '',
      workflowsDir: resolve(env.NEAREDIT_WORKFLOWS_DIR || resolve(dataDir, 'workflows')),
    },
    // Narration from text: the engine, and what each one needs (SPEECH.md § Engines)
    speech: {
      provider: env.SPEECH_PROVIDER || 'auto', // auto | kokoro | openai | system | command | none
      python: env.SPEECH_PYTHON || env.CUTOUT_PYTHON || env.FASTER_WHISPER_PYTHON || 'python3',
      model: env.SPEECH_MODEL || '', // kokoro: the .onnx file; openai: the model's name
      url: env.SPEECH_URL || '',
      apiKey: env.SPEECH_API_KEY || '',
      command: env.SPEECH_COMMAND || '',
    },
  };
}
