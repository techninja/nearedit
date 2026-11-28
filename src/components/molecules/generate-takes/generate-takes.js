/**
 * The takes of a generated clip, as a strip: every result that was made
 * is kept until somebody removes it, and the one that plays is marked.
 * A picture or a video shows its thumbnail, narration its waveform with a
 * button to hear it. Pressing a take makes it the one the clip plays;
 * the small cross removes one (its file stays on disk).
 * @module components/molecules/generate-takes
 */

import { define, html } from 'hybrids';
import { listenState } from '#utils/generateUi/listen.js';
import * as on from '#utils/generateUi/takeEvents.js';
import { takeViews } from '#utils/generateUi/takesView.js';
import { waveSvg } from '#utils/generateUi/waveSvg.js';
import { getWave, onWaveLoaded } from '#utils/timeline/waveCache.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';

/** @typedef {import('#utils/generateUi/takeEvents.js').GenerateTakesHost} GenerateTakesHost */
/** @typedef {import('#utils/generateUi/takesView.js').TakeView} TakeView */

/**
 * What a take shows of itself.
 * @param {TakeView} take
 */
function picture(take) {
  if (take.picture) return html`<img src="${take.picture}" alt="" loading="lazy" />`;
  const wave = take.standIn ? null : getWave(take.file).wave;
  return html`<span
    class="generate-takes-wave"
    innerHTML="${waveSvg(wave, take.duration)}"
  ></span>`;
}

/**
 * One take: the button that chooses it, and what else can be done with it.
 * @param {TakeView} take
 * @param {GenerateTakesHost} host
 */
function tile(take, { locked, listening }) {
  const heard = listening.owner === `take:${take.file}`;
  return html`<div
    class="generate-takes-take"
    data-take="${take.index}"
    data-media="${take.media}"
    data-standin="${String(take.standIn)}"
  >
    <button
      type="button"
      class="generate-takes-choose"
      aria-pressed="${String(take.playing)}"
      aria-label="${`${take.label}${take.playing ? ', playing' : ''}`}"
      title="${take.title}"
      disabled="${locked}"
      onclick="${on.handleChoose}"
    >
      ${picture(take)}
      <span class="generate-takes-label">${take.label}</span>
    </button>
    ${take.media === 'audio' && !take.standIn
      ? html`<button
          type="button"
          class="icon-btn generate-takes-listen"
          aria-pressed="${String(heard)}"
          aria-label="${`${heard ? 'Stop' : 'Hear'} ${take.label}`}"
          title="${heard ? 'Stop' : 'Listen'}"
          onclick="${on.handleListen}"
        >
          <app-icon name="${heard ? 'stop' : 'play'}" size="sm"></app-icon>
        </button>`
      : html``}
    ${take.standIn
      ? html``
      : html`<button
          type="button"
          class="icon-btn generate-takes-remove"
          aria-label="${`Remove ${take.label}`}"
          title="Remove this take from the clip"
          disabled="${locked}"
          onclick="${on.handleRemove}"
        >
          <app-icon name="x" size="sm"></app-icon>
        </button>`}
  </div>`.key(take.key);
}

/** @type {import('hybrids').Component<GenerateTakesHost>} */
export default define({
  tag: 'generate-takes',
  clip: { value: /** @type {any} */ ({}) },
  locked: false,
  listening: watch(listenState),
  waves: {
    value: 0,
    connect: (host) => onWaveLoaded(() => void (host.waves += 1)),
  },
  render: {
    value: (host) => {
      const takes = host.waves >= 0 ? takeViews(host.clip) : [];
      if (!takes.length) return html``;
      return html`<div class="generate-takes" role="group" aria-label="Takes">
        ${takes.map((take) => tile(take, host))}
      </div>`;
    },
    shadow: false,
  },
});
