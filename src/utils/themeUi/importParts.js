/**
 * Bringing a theme in, first step (`<theme-import>`), as template
 * functions: where a file is dropped or picked and where its text is
 * pasted, and what went wrong with the last one — and the parts both steps
 * have. The second step, looking at it on the page, is `trialParts.js`.
 * @module utils/themeUi/importParts
 */

import { html } from 'hybrids';
import * as on from './importEvents.js';
import '#atoms/app-icon/index.js';

/** @typedef {import('./importEvents.js').ThemeImportHost} ThemeImportHost */

/** What the file picker offers: Base16 schemes and Design Tokens files. */
const ACCEPT = '.yaml,.yml,.json,.txt,application/json,application/design-tokens+json';

/** The title bar of both steps, with the way back to the list. */
export const head = html`
  <header class="dialog-header">
    <button
      type="button"
      class="icon-btn"
      aria-label="Back to the themes"
      title="Back to the themes (Escape)"
      onclick="${on.handleCancel}"
    >
      <app-icon name="chevron-left" size="sm"></app-icon>
    </button>
    <h2 class="theme-import-title">Import a theme</h2>
  </header>
`;

/** The file input behind "Choose a file…". */
export const fileInput = html`
  <input
    type="file"
    class="theme-import-file"
    hidden
    tabindex="-1"
    accept="${ACCEPT}"
    onchange="${on.handleFile}"
  />
`;

/**
 * Why the last file was refused, or could not be kept.
 * @param {{ error: string, problems: string[] }} state
 */
export function refusal({ error, problems }) {
  if (!error) return html``;
  return html`
    <div class="app-callout app-callout-error" role="alert">
      <app-icon name="alert" size="sm"></app-icon>
      <div class="app-callout-body">
        <strong>${error}</strong>
        ${problems.length
          ? html`<ul class="theme-import-lines">
              ${problems.map((line) => html`<li>${line}</li>`)}
            </ul>`
          : html``}
      </div>
    </div>
  `;
}

/**
 * What is being done right now, for the foot of a step.
 * @param {string} doing - '' when nothing is
 */
export const busyLine = (doing) => html`
  <span class="theme-import-busy" role="status">
    ${doing ? html`<span class="spinner"></span> ${doing}` : html``}
  </span>
`;

/**
 * The first step: give a file.
 * @param {ThemeImportHost} host
 * @returns {import('hybrids').UpdateFunctionWithMethods<ThemeImportHost>}
 */
export function pickView({ state }) {
  return html`
    ${head}
    <div class="dialog-body theme-import-body">
      <div class="theme-import-drop ${state.dragging ? 'theme-import-drop-over' : ''}">
        <app-icon name="file-down" size="lg"></app-icon>
        <p>Drop a theme file here <small>or anywhere on the page</small></p>
        <button type="button" class="btn btn-secondary" data-autofocus onclick="${on.handlePick}">
          Choose a file…
        </button>
        ${fileInput}
      </div>
      <p class="theme-import-hint">
        A Base16 scheme (YAML or JSON) or a Design Tokens file (<code>.tokens.json</code>). You see
        it on the whole page before anything is kept.
      </p>
      <label class="theme-import-field">
        <span class="field-label">Or paste its text</span>
        <textarea
          class="field-input theme-import-text"
          rows="3"
          spellcheck="false"
          placeholder='base00: "#1e1e2e" …'
          value="${state.pasted}"
          oninput="${on.handlePasted}"
          onpaste="${on.handlePaste}"
        ></textarea>
      </label>
      ${refusal(state)}
    </div>
    <footer class="dialog-footer">
      ${busyLine(state.busy)}
      <button
        type="button"
        class="btn btn-primary theme-import-try"
        disabled="${!state.pasted.trim()}"
        onclick="${on.handleTryPasted}"
      >
        Try it
      </button>
    </footer>
  `;
}
