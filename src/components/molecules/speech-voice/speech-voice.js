/**
 * Voice picker — the voices of the speech engine in use, by name and
 * language, with a button to hear a sample of the chosen one before
 * deciding. Reports a choice as a bubbling `field-change` event
 * (`{ name, value, phase: 'commit' }`), like every inspector field.
 * Without an engine it says so and keeps the voice it was given.
 * @module components/molecules/speech-voice
 */

import { define, html } from 'hybrids';
import { listenState } from '#utils/generateUi/listen.js';
import { hearVoice } from '#utils/generateUi/voiceSample.js';
import { emitChange } from '#utils/inspector/fieldEvents.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';

/**
 * @typedef {Object} SpeechVoiceHost
 * @property {string} name - The field it edits, e.g. `generate.voice`
 * @property {string} value - The chosen voice's id; '' lets the engine choose
 * @property {{ id: string, name: string, language: string }[]} voices
 * @property {boolean} disabled
 * @property {import('#utils/generateUi/listen.js').ListenState} listening
 */

/** @typedef {SpeechVoiceHost & HTMLElement} Host */

/** @param {Host} host @param {Event} event */
function handleChoice(host, event) {
  event.stopPropagation();
  emitChange(host, host.name, /** @type {HTMLSelectElement} */ (event.target).value);
}

/** Hear the chosen voice, or stop it. @param {Host} host */
function handleSample(host) {
  const voice = host.value || host.voices[0]?.id;
  if (voice) hearVoice(voice);
}

/**
 * @param {{ id: string, name: string, language: string }} voice
 * @returns {string} "Heart — American English"
 */
const voiceText = (voice) => (voice.language ? `${voice.name} — ${voice.language}` : voice.name);

/** @type {import('hybrids').Component<SpeechVoiceHost>} */
export default define({
  tag: 'speech-voice',
  name: 'voice',
  value: '',
  voices: { value: [] },
  disabled: false,
  listening: watch(listenState),
  render: {
    value: ({ value, voices, disabled, listening }) => {
      const known = !value || voices.some((voice) => voice.id === value);
      const mine = `voice:${value || voices[0]?.id || ''}`;
      const playing = listening.owner === mine;
      return html`
        <span class="speech-voice-row">
          <select
            class="field-input"
            aria-label="Voice"
            disabled="${disabled || !voices.length}"
            onchange="${handleChoice}"
          >
            ${voices.length
              ? html``
              : html`<option value="${value}">${value || 'No voices'}</option>`}
            ${known || !voices.length
              ? html``
              : html`<option value="${value}" selected>
                  ${value} — not a voice of this engine
                </option>`}
            ${voices.map(
              (voice) =>
                html`<option value="${voice.id}" selected="${voice.id === value}">
                  ${voiceText(voice)}
                </option>`,
            )}
          </select>
          <button
            type="button"
            class="btn btn-secondary speech-voice-sample"
            aria-pressed="${String(playing)}"
            title="Hear a sample of this voice"
            disabled="${!voices.length}"
            onclick="${handleSample}"
          >
            <app-icon name="${playing ? 'stop' : 'play'}" size="sm"></app-icon>
            ${playing ? (listening.loading ? 'Loading…' : 'Stop') : 'Hear a sample'}
          </button>
        </span>
        ${listening.problem && listening.failed === mine
          ? html`<p class="error-message speech-voice-problem" role="alert">
              ${listening.problem}
            </p>`
          : html``}
      `;
    },
    shadow: false,
  },
});
