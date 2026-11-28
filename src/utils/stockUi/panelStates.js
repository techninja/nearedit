/**
 * The body of the picture search (`<stock-panel>`) in each of its states:
 * before a search, the collections that could not be listed, a provider
 * that cannot be asked (with what to set, in the server's words),
 * searching, a provider that asks to slow down — a note with a countdown,
 * not an error — a failure, and an answer.
 * @module utils/stockUi/panelStates
 */

import { html } from 'hybrids';
import { limitedLine, waitSeconds } from './finderModel.js';
import * as on from './panelEvents.js';
import { answer, providerNote } from './panelParts.js';
import { currentProvider } from './providers.js';

/** @typedef {import('./finderModel.js').FinderState} FinderState */
/** @typedef {import('hybrids').UpdateFunctionWithMethods<any>} Template */

/**
 * A boxed note with a button under it.
 * @param {{ kind: string, icon: string, title: string, lines: string[], action?: string,
 *   run?: (host: any, event: Event) => void, disabled?: boolean }} note
 * @returns {Template}
 */
function callout({ kind, icon, title, lines, action, run, disabled = false }) {
  const failed = kind === 'failed';
  return html`<div
    class="${`app-callout stock-panel-callout stock-panel-${kind} ${failed ? 'app-callout-error' : ''}`}"
    role="${failed ? 'alert' : 'status'}"
  >
    <app-icon name="${icon}" size="sm"></app-icon>
    <div class="app-callout-body">
      <strong>${title}</strong>
      ${lines
        .filter(Boolean)
        .map((line, i) => html`<span class="${i ? 'app-muted' : ''}">${line}</span>`)}
      ${action
        ? html`<span>
            <button type="button" class="btn btn-secondary" disabled="${disabled}" onclick="${run}">
              ${action}
            </button>
          </span>`
        : html``}
    </div>
  </div>`;
}

/**
 * The body of the panel.
 * @param {FinderState} state
 * @param {{ present: string[], ratio: string }} with_
 * @returns {Template}
 */
export function panelBody(state, with_) {
  const provider = currentProvider(state.providers, state.provider);
  if (state.listing === 'failed')
    return callout({
      ...{ kind: 'failed', icon: 'alert', title: 'The collections could not be listed' },
      ...{ lines: [state.listError], action: 'Try again', run: on.handleProviders },
    });
  if (!provider) return html`<div class="empty-state"><span class="spinner"></span></div>`;
  if (!provider.available)
    return html`${callout({
      ...{ kind: 'unavailable', icon: 'lock', lines: [provider.reason] },
      title: `${provider.name} cannot be searched yet`,
    })}
    ${providerNote(provider)}`;
  if (state.status === 'limited') {
    const waiting = waitSeconds(state.retryAt, state.now) > 0;
    return callout({
      ...{ kind: 'limited', icon: 'timer', title: `${provider.name} asks to slow down` },
      lines: [limitedLine(state.error, state.retryAt, state.now), state.detail],
      ...{ action: 'Search again', run: on.handleSearch, disabled: waiting },
    });
  }
  if (state.status === 'failed')
    return callout({
      ...{ kind: 'failed', icon: 'alert', title: 'The search failed' },
      ...{ lines: [state.error, state.detail], action: 'Try again', run: on.handleSearch },
    });
  if (state.asked) return answer(state, with_);
  if (state.status === 'searching')
    return html`<div class="empty-state" role="status">
      <span class="spinner"></span> Asking ${provider.name}…
    </div>`;
  return html`<div class="empty-state stock-panel-start">
      <app-icon name="image" size="lg"></app-icon>
      <strong>Pictures to cover what is said</strong>
      <span>
        Search an open collection, pick a picture, and it lands on the timeline above your footage
        with a slow move over it. Its credit comes along and writes itself at export.
      </span>
    </div>
    ${providerNote(provider)}`;
}
