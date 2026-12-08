/**
 * Editor bar organism — the editor's slim header: the way back to the
 * project, what is open (with its aspect ratio), whether it is saved,
 * undo and redo, the theme, the job tray and Export.
 * Reads `ProjectState` and `#utils/ui/editorPage.js`.
 * @module components/organisms/app-editor-bar
 */

import { html, define, store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { saveNow } from '#utils/editor/project.js';
import { redo, undo } from '#utils/editor/session.js';
import { shortcutLabel } from '#utils/keyboard/index.js';
import { editorPageState, setExportOpen } from '#utils/ui/editorPage.js';
import { watch } from '#utils/ui/observable.js';
import { saveIndicator } from '#utils/ui/saveState.js';
import '#atoms/app-icon/index.js';
import '#organisms/job-tray/index.js';
import '#organisms/theme-menu/index.js';
import { breadcrumb, backHref } from './appEditorBarBreadcrumb.js';

/**
 * @typedef {Object} AppEditorBarHost
 * @property {import('#store/ProjectState.js').ProjectStateShape} project
 * @property {import('#utils/ui/editorPage.js').EditorPageState} page
 */

const SAVE_ICONS = { saved: 'check', saving: 'loader', error: 'alert' };
const themeMenu = () => html`<theme-menu shortcut="${shortcutLabel('theme.switch')}"></theme-menu>`;

/**
 *
 */
function handleExport() {
  setExportOpen(true);
}

/**
 * @param {import('#utils/ui/saveState.js').SaveIndicator} save
 */
function saveTemplate(save) {
  if (save.kind === 'none') return html``;
  if (save.kind === 'error')
    return html`
      <button
        type="button"
        class="app-editor-bar-save app-editor-bar-save-error"
        title="${save.detail}"
        onclick="${saveNow}"
      >
        <app-icon name="alert" size="sm"></app-icon>
        <span>${save.label}</span>
        <span class="app-editor-bar-retry">Retry</span>
      </button>
    `;
  return html`
    <span
      class="app-editor-bar-save app-editor-bar-save-${save.kind}"
      role="status"
      title="${save.detail}"
    >
      ${save.kind === 'saving'
        ? html`<span class="spinner"></span>`
        : html`<app-icon name="${SAVE_ICONS[save.kind]}" size="sm"></app-icon>`}
      <span>${save.label}</span>
    </span>
  `;
}

/** @type {import('hybrids').Component<AppEditorBarHost>} */
export default define({
  tag: 'app-editor-bar',
  project: store(ProjectState),
  page: watch(editorPageState),
  render: {
    value: ({ project, page }) => {
      const { projectId, parentAdaptationId, compositionId, parentAdaptationName, parentClipName } =
        project;
      const back = backHref(compositionId, parentAdaptationId, projectId);
      const ready = page.status === 'ready';
      return html`
        <header class="app-editor-bar">
          <a
            class="icon-btn"
            href="${back}"
            aria-label="${compositionId && parentAdaptationId
              ? 'Back to adaptation'
              : 'Back to the project'}"
            title="${compositionId && parentAdaptationId
              ? 'Back to adaptation'
              : 'Back to the project'}"
          >
            <app-icon name="chevron-left" size="sm"></app-icon>
          </a>
          ${breadcrumb(
            projectId,
            project.projectName,
            project.adaptationName,
            project.aspectRatio,
            compositionId,
            parentAdaptationId,
            parentAdaptationName,
            parentClipName,
            ready,
          )}
          ${saveTemplate(saveIndicator(project))}
          <span class="toolbar-spacer"></span>
          <div class="toolbar-group">
            <button
              type="button"
              class="icon-btn"
              aria-label="Undo"
              title="Undo (Ctrl/⌘+Z)"
              disabled="${!page.canUndo}"
              onclick="${undo}"
            >
              <app-icon name="undo" size="sm"></app-icon>
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="Redo"
              title="Redo (Ctrl/⌘+Shift+Z)"
              disabled="${!page.canRedo}"
              onclick="${redo}"
            >
              <app-icon name="redo" size="sm"></app-icon>
            </button>
          </div>
          ${themeMenu()}
          <job-tray></job-tray>
          ${compositionId
            ? html``
            : html` <button
                type="button"
                class="btn btn-primary app-editor-bar-export"
                title="Export a video file"
                disabled="${!ready}"
                onclick="${handleExport}"
              >
                <app-icon name="export" size="sm"></app-icon>
                <span>Export</span>
              </button>`}
        </header>
      `;
    },
    shadow: false,
  },
});
