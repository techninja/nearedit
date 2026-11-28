/**
 * Bringing a theme in, second step, as template functions: the page shows
 * the theme, and this says what it is — its colours, where it comes from,
 * which colours were moved to stay readable, what is worth knowing and
 * what is missing — with the name it will be kept under, Keep and Cancel.
 * @module utils/themeUi/importLook
 */

import { html } from 'hybrids';
import { SWATCH_ROLES } from './entries.js';
import * as on from './importEvents.js';
import { fileInput, head, refusal } from './importParts.js';
import { naming } from './naming.js';
import { movedSummary, readNotes, readProblems } from './plainWords.js';
import '#atoms/theme-swatch/index.js';

/** @typedef {import('./importEvents.js').ThemeImportHost} ThemeImportHost */

const FORMATS = { base16: 'Base16 scheme', tokens: 'Design Tokens file' };

/** @type {(n: number, one: string, many: string) => string} */
const count = (n, one, many) => (n === 1 ? one : many.replace('#', String(n)));

/**
 * A colour as a small square and its value.
 * @param {string} hex
 */
const colour = (hex) =>
  html`<span class="theme-import-colour" style="${{ background: hex }}"></span><code>${hex}</code>`;

/**
 * What the server noted and found, folded away under a line each.
 * @param {import('./api.js').ThemeAnswer} answer
 */
function findings(answer) {
  const { moved, other } = readNotes(answer.notes);
  const { warnings } = readProblems(answer.problems);
  return html`
    ${moved.length
      ? html`<details class="theme-import-notes">
          <summary>${movedSummary(moved)}</summary>
          <ul class="theme-import-moved">
            ${moved.map(
              (move) =>
                html`<li title="${`Moved to read at ${move.least}:1`}">
                  <span>${move.what}</span> ${colour(move.from)} <span aria-hidden="true">→</span
                  ><span class="sr-only">became</span>
                  ${colour(move.to)}
                </li>`,
            )}
          </ul>
        </details>`
      : html``}
    ${[...other, ...warnings].length
      ? html`<details class="theme-import-notes">
          <summary>
            ${count(
              other.length + warnings.length,
              '1 thing worth knowing',
              '# things worth knowing',
            )}
          </summary>
          <ul>
            ${[...other, ...warnings].map((line) => html`<li>${line}</li>`)}
          </ul>
        </details>`
      : html``}
  `;
}

/**
 * The second step: the page shows the theme; keep it or not.
 * @param {ThemeImportHost} host
 * @returns {import('hybrids').UpdateFunctionWithMethods<ThemeImportHost>}
 */
export function lookView({ state, menu }) {
  const { answer, name, fileName } = state;
  const swatches = Object.fromEntries(SWATCH_ROLES.map((role) => [role, answer.roles[role]]));
  const named = naming(name, menu.themes, fileName);
  const { errors } = readProblems(answer.problems);
  const missing = { error: 'It cannot be kept as it is:', problems: errors };
  const busy = Boolean(state.busy);
  const where = named.replaces
    ? `Your library has “${named.replaces}” under this name. Keeping replaces it — you are asked first.`
    : `It will be kept as ${named.file}.`;
  const kind = [answer.scheme === 'light' ? 'Light' : 'Dark', FORMATS[answer.format], fileName];
  return html`
    ${head}
    <div class="theme-import-body">
      <div class="theme-import-what">
        <theme-swatch size="lg" colors="${swatches}"></theme-swatch>
        <p>
          <strong>${name.trim() || 'A theme without a name'}</strong>
          <span>${kind.filter(Boolean).join(' · ')}</span>
          <span>${answer.description}</span>
        </p>
      </div>
      <p class="theme-import-live">The whole page shows it now. Nothing is kept yet.</p>
      ${findings(answer)} ${errors.length ? refusal(missing) : html``}
      <label class="theme-import-field">
        <span class="field-label">Name</span>
        <input
          type="text"
          class="field-input theme-import-name"
          data-autofocus
          maxlength="80"
          autocomplete="off"
          aria-describedby="theme-import-naming"
          aria-invalid="${named.issue ? 'true' : 'false'}"
          value="${name}"
          oninput="${on.handleName}"
          onkeydown="${on.handleNameKey}"
        />
      </label>
      <p
        id="theme-import-naming"
        class="theme-import-naming ${named.issue ? 'theme-import-issue' : ''}"
      >
        ${named.issue || where}
      </p>
      ${refusal(state)}
    </div>
    <footer class="theme-import-foot">
      <button type="button" class="btn btn-ghost" disabled="${busy}" onclick="${on.handlePick}">
        Another file…
      </button>
      ${fileInput}
      <span class="theme-import-busy" role="status">
        ${busy ? html`<span class="spinner"></span> ${state.busy}` : html``}
      </span>
      <button type="button" class="btn btn-secondary" onclick="${on.handleCancel}">Cancel</button>
      <button
        type="button"
        class="btn btn-primary theme-import-keep"
        disabled="${busy || Boolean(named.issue) || errors.length > 0}"
        onclick="${on.handleKeep}"
      >
        Keep
      </button>
    </footer>
  `;
}
