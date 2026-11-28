/**
 * Bringing a theme in, first step, as template functions: where a file is
 * dropped or picked and where its text is pasted, and what went wrong with
 * the last one. The second step — looking at it on the page — is in
 * `importLook.js`.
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
  <header class="theme-import-head">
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
    <div class="theme-import-alert" role="alert">
      <app-icon name="alert" size="sm"></app-icon>
      <div>
        <strong>${error}</strong>
        ${problems.length
          ? html`<ul>
              ${problems.map((line) => html`<li>${line}</li>`)}
            </ul>`
          : html``}
      </div>
    </div>
  `;
}

/**
 * The first step: give a file.
 * @param {ThemeImportHost} host
 * @returns {import('hybrids').UpdateFunctionWithMethods<ThemeImportHost>}
 */
export function pickView({ state }) {
  const busy = Boolean(state.busy);
  return html`
    ${head}
    <div class="theme-import-body">
      <div class="theme-import-drop ${state.dragging ? 'theme-import-drop-over' : ''}">
        <app-icon name="file-down" size="lg"></app-icon>
        <p>Drop a theme file here <small>or anywhere on the page</small></p>
        <button
          type="button"
          class="btn btn-secondary"
          data-autofocus
          disabled="${busy}"
          onclick="${on.handlePick}"
        >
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
    <footer class="theme-import-foot">
      <span class="theme-import-busy" role="status">
        ${busy ? html`<span class="spinner"></span> ${state.busy}` : html``}
      </span>
      <button
        type="button"
        class="btn btn-primary theme-import-try"
        disabled="${busy || !state.pasted.trim()}"
        onclick="${on.handleTryPasted}"
      >
        Try it
      </button>
    </footer>
  `;
}
