/**
 * Breadcrumb template for the editor bar.
 * @module components/organisms/app-editor-bar/appEditorBarBreadcrumb
 */

import { html } from 'hybrids';
import { projectUrl, editorUrl } from '#utils/ui/routes.js';

/**
 * @param {string} projectId @param {string} projectName
 * @param {string} adaptationName @param {string} aspectRatio
 * @param {string} compositionId @param {string} parentAdaptationId
 * @param {string} parentAdaptationName @param {string} parentClipName
 * @param {boolean} ready
 */
export function breadcrumb(
  projectId,
  projectName,
  adaptationName,
  aspectRatio,
  compositionId,
  parentAdaptationId,
  parentAdaptationName,
  parentClipName,
  ready,
) {
  const back =
    compositionId && parentAdaptationId
      ? editorUrl(projectId, parentAdaptationId)
      : projectId
        ? projectUrl(projectId)
        : '/';
  const chip = ready
    ? html`<span class="chip app-editor-bar-aspect"
        >${compositionId ? 'Composition' : aspectRatio}</span
      >`
    : html``;
  if (compositionId) {
    return html`
      <div class="app-editor-bar-names">
        <a class="app-editor-bar-project" href="${projectId ? projectUrl(projectId) : '/'}"
          >${projectName}</a
        >
        <span class="app-editor-bar-sep">/</span>
        <a class="app-editor-bar-project" href="${back}"
          >${parentAdaptationName || adaptationName}</a
        >
        ${parentClipName
          ? html`<span class="app-editor-bar-sep">/</span
              ><span class="app-editor-bar-project">${parentClipName}</span>`
          : html``}
        <span class="app-editor-bar-sep">/</span>
        <strong class="app-editor-bar-adaptation">${adaptationName}</strong>
        ${chip}
      </div>
    `;
  }
  return html`
    <div class="app-editor-bar-names">
      <a class="app-editor-bar-project" href="${projectId ? projectUrl(projectId) : '/'}"
        >${projectName}</a
      >
      ${projectName ? html`<span class="app-editor-bar-sep">/</span>` : html``}
      <strong class="app-editor-bar-adaptation">${adaptationName}</strong>
      ${chip}
    </div>
  `;
}

/** @param {string} compositionId @param {string} parentAdaptationId @param {string} projectId */
export function backHref(compositionId, parentAdaptationId, projectId) {
  if (compositionId && parentAdaptationId) return editorUrl(projectId, parentAdaptationId);
  return projectId ? projectUrl(projectId) : '/';
}
