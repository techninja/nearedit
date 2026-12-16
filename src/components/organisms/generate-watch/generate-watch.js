/**
 * Generate watch organism — the part of generated clips that is there
 * whether or not the inspector is open. While it is on the page (the
 * editor mounts one) stand-in cards are kept drawn, the jobs a person
 * asked for are followed — also across a reload — and their takes attached
 * (`#utils/generateUi/runtime.js`), and timeline clips carry the badge. It
 * draws nothing; it tells screen readers when a generation starts or fails.
 * @module components/organisms/generate-watch
 */

import { define, html } from 'hybrids';
import { generatedClips } from '#utils/edl/index.js';
import { getDoc } from '#utils/editor/session.js';
import { registerGenerateBadge } from '#utils/generateUi/badge.js';
import { ensureConnected } from '#utils/generateUi/connected.js';
import { startGenerating } from '#utils/generateUi/runtime.js';
import { describeJobs, generateUi } from '#utils/generateUi/state.js';

/**
 * @typedef {Object} GenerateWatchHost
 * @property {import('#utils/generateUi/state.js').GenerateUi} ui
 */

/**
 * Look after the generated clips for as long as the element is on the page.
 * @param {HTMLElement} _host
 * @param {string} _key
 * @param {() => void} invalidate
 * @returns {() => void}
 */
function run(_host, _key, invalidate) {
  const stops = [
    startGenerating(),
    registerGenerateBadge(),
    generateUi.subscribe(() => invalidate()),
  ];
  // The badge of a stand-in says whether anything could make it: asked only
  // for a document that has generated clips.
  if (generatedClips(getDoc()).length) ensureConnected();
  return () => {
    for (const stop of stops) stop();
  };
}

/** @type {import('hybrids').Component<GenerateWatchHost>} */
export default define({
  tag: 'generate-watch',
  ui: { value: () => generateUi.get(), connect: run },
  render: {
    value: ({ ui }) => html`<span class="sr-only" role="status">${describeJobs(ui)}</span>`,
    shadow: false,
  },
});
