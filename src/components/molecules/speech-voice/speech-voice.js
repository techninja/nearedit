/**
 * Voice picker — the voices of the speech engine in use, by name and
 * language, with a button to hear a sample of the chosen one before
 * deciding. Reports a choice as a bubbling `field-change` event
 * (`{ name, value, phase: 'commit' }`), like every inspector field.
 * Without an engine it says so and keeps the voice it was given; for an
 * engine that lists no voices the id is typed.
 * @module components/molecules/speech-voice
 */

import { define, html } from 'hybrids';
import { listenState } from '#utils/generateUi/listen.js';
import { hearVoice } from '#utils/generateUi/voiceSample.js';
import { voiceGroups } from '#utils/generateUi/voices.js';
import { emitChange } from '#utils/inspector/fieldEvents.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';

/**
 * @typedef {Object} SpeechVoiceHost
 * @property {string} name - The field it edits, e.g. `generate.voice`
 * @property {string} value - The chosen voice's id; '' is the engine's own choice
 * @property {{ id: string, name: string, language: string }[]} voices
 * @property {string} fallback - The voice a clip that names none gets
 * @property {boolean} free - The engine lists no voices: the id is typed
 * @property {boolean} disabled
 * @property {import('#utils/generateUi/listen.js').ListenState} listening
 */

/** @typedef {SpeechVoiceHost & HTMLElement} Host */

/** @param {Host} host @param {Event} event */
function handleChoice(host, event) {
  event.stopPropagation();
  emitChange(host, host.name, /** @type {HTMLInputElement} */ (event.target).value.trim());
}

/** Keys typed in the box stay there; Enter takes the voice. @param {Host} _host @param {KeyboardEvent} event */
function handleKeys(_host, event) {
  event.stopPropagation();
  if (event.key === 'Enter') /** @type {HTMLElement} */ (event.target).blur();
}

/** @type {(host: SpeechVoiceHost) => string} The voice a sample is heard of */
const heardVoice = ({ value, fallback, voices }) => value || fallback || voices[0]?.id || '';

/** Hear the chosen voice, or stop it. @param {Host} host */
function handleSample(host) {
  hearVoice(heardVoice(host));
}

/**
 * The list of voices — by language when there are several — or, for an
 * engine that lists none, a box to type one in.
 * @param {SpeechVoiceHost} host
 */
function picker({ value, voices, fallback, free, disabled }) {
  if (free)
    return html`<input
      class="field-input"
      type="text"
      aria-label="Voice"
      placeholder="${fallback || 'The engine’s own voice'}"
      value="${value}"
      disabled="${disabled}"
      onchange="${handleChoice}"
      onkeydown="${handleKeys}"
    />`;
  const known = !value || voices.some((voice) => voice.id === value);
  const usual = voices.find((voice) => voice.id === fallback);
  const option = (/** @type {SpeechVoiceHost['voices'][0]} */ voice) =>
    html`<option value="${voice.id}" selected="${voice.id === value}">${voice.name}</option>`;
  const groups = voiceGroups(voices);
  return html`<select
    class="field-input"
    aria-label="Voice"
    disabled="${disabled || !voices.length}"
    onchange="${handleChoice}"
  >
    <option value="" selected="${!value}">
      ${voices.length ? `The usual voice${usual ? ` — ${usual.name}` : ''}` : 'No voices'}
    </option>
    ${known
      ? html``
      : html`<option value="${value}" selected>
          ${value}${voices.length ? ' — not a voice of this engine' : ''}
        </option>`}
    ${groups.length > 1
      ? groups.map(
          (group) =>
            html`<optgroup label="${group.language}">${group.voices.map(option)}</optgroup>`,
        )
      : voices.map(option)}
  </select>`;
}

/** @type {import('hybrids').Component<SpeechVoiceHost>} */
export default define({
  tag: 'speech-voice',
  name: 'voice',
  value: '',
  voices: { value: [] },
  fallback: '',
  free: false,
  disabled: false,
  listening: watch(listenState),
  render: {
    value: (host) => {
      const { listening } = host;
      const mine = `voice:${heardVoice(host)}`;
      const playing = listening.owner === mine;
      return html`
        <span class="speech-voice-row">
          ${picker(host)}
          <button
            type="button"
            class="btn btn-secondary speech-voice-sample"
            aria-pressed="${String(playing)}"
            title="Hear a sample of this voice"
            disabled="${!host.free && !host.voices.length}"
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
