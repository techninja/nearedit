/**
 * What is connected — the list under Create ▸ Generate that says plainly
 * what this server has that can generate: each generator with what it
 * makes, or why it is not there in the server's own words, and what can
 * narrate; where to read how to connect one; and a button that has the
 * server look again. Most machines have nothing connected, and this is
 * where a person learns that — and what to do.
 * @module components/molecules/generate-connected
 */

import { define, html } from 'hybrids';
import { SETUP_GUIDE } from '#utils/generateUi/can.js';
import { checkConnected, ensureConnected } from '#utils/generateUi/connected.js';
import { connectedRows, connectedSummary } from '#utils/generateUi/connectedView.js';
import { generateUi } from '#utils/generateUi/state.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-icon/app-icon.js';

/**
 * @typedef {Object} GenerateConnectedHost
 * @property {import('#utils/generateUi/state.js').GenerateUi} ui
 */

const GROUPS = /** @type {const} */ ([
  { group: 'picture', title: 'Pictures and video' },
  { group: 'speech', title: 'Narration' },
]);

/** Have the server ask every generator again. */
const handleCheck = () => void checkConnected(true);

/** @type {import('hybrids').Component<GenerateConnectedHost>} */
export default define({
  tag: 'generate-connected',
  ui: {
    ...watch(generateUi),
    connect: (host, key, invalidate) => {
      ensureConnected();
      return watch(generateUi).connect(host, key, invalidate);
    },
  },
  render: {
    value: ({ ui }) => {
      const { connected } = ui;
      const rows = connectedRows(connected);
      return html`
        <div class="field-group-title">What is connected</div>
        <p class="generate-connected-summary" role="status">${connectedSummary(connected)}</p>
        ${GROUPS.map(({ group, title }) => {
          const mine = rows.filter((row) => row.group === group);
          return mine.length
            ? html`<ul class="generate-connected-list" aria-label="${title}">
                <li class="generate-connected-group">${title}</li>
                ${mine.map((row) =>
                  html`<li data-id="${row.id}" data-on="${String(row.on)}">
                    <app-icon name="${row.on ? 'check' : 'x'}" size="sm"></app-icon>
                    <span class="generate-connected-name">${row.name}</span>
                    <span class="generate-connected-text">${row.text}</span>
                  </li>`.key(row.id),
                )}
              </ul>`
            : html``;
        })}
        <p class="generate-connected-guide">
          How to connect a generator: <code>${SETUP_GUIDE}</code>. For narration, run
          <code>npm run install-speech</code> on the machine NearEdit runs on.
        </p>
        <button
          type="button"
          class="btn btn-secondary generate-connected-check"
          disabled="${connected.checking}"
          onclick="${handleCheck}"
        >
          <app-icon name="refresh" size="sm"></app-icon>
          ${connected.checking ? 'Checking…' : 'Check again'}
        </button>
      `;
    },
    shadow: false,
  },
});
