/**
 * Composition editor page — the same editor layout as `editor-view`, but
 * opened via `/editor/:projectId/composition/:compositionId` and loading
 * a composition's EDL rather than an adaptation's.
 * @module pages/editor/composition-view
 */

import { html, define, router, store } from 'hybrids';
import AppState, { setAppState } from '#store/AppState.js';
import { TABS, dockPanels, failureTemplate } from '#pages/editor/editor-parts.js';
import { veilTemplate } from '#pages/editor/editor-veil.js';
import { handleSplitEvent } from '#utils/ui/editorLayout.js';
import { editorPageState, enterEditor, leaveEditor, setExportOpen } from '#utils/ui/editorPage.js';
import { dockTabOf, layoutVars, sheetAfterTap } from '#utils/ui/layout.js';
import { watch } from '#utils/ui/observable.js';
import '#atoms/app-splitter/index.js';
import '#atoms/transport-controls/index.js';
import '#molecules/app-tabs/index.js';
import '#organisms/app-editor-bar/index.js';
import '#organisms/export-dialog/index.js';
import '#organisms/timeline-panel/index.js';
import '#organisms/video-preview/index.js';

/**
 * @typedef {Object} CompositionViewHost
 * @property {string} projectId - From the URL
 * @property {string} compositionId - From the URL
 * @property {import('#store/AppState.js').AppStateShape} layout
 * @property {import('#utils/ui/editorPage.js').EditorPageState} page
 */

/** @param {CompositionViewHost & HTMLElement} host @param {CustomEvent} event */
function handleSplit(host, event) {
  handleSplitEvent(host.querySelector('.editor-view'), event);
}

/** @param {CompositionViewHost} _host @param {CustomEvent} event */
const handleTab = (_host, event) => setAppState({ dockTab: event.detail.id });

const handleTranscript = () => setAppState({ dockTab: 'transcript', sheetOpen: true });

/** @param {CompositionViewHost} host @param {CustomEvent} event */
const handleBarTab = (host, event) => setAppState(sheetAfterTap(host.layout, event.detail.id));

/** @param {CompositionViewHost} host */
function openFromUrl(host) {
  if (host.projectId && host.compositionId)
    enterEditor(
      host.projectId,
      '',
      host.compositionId,
      host.parentAdaptationId,
      host.parentAdaptationName,
      host.parentClipName,
    );
}

const handleExportClose = () => setExportOpen(false);

/** @param {CompositionViewHost} host @returns {any} */
function layoutTemplate({ layout, page }) {
  const tab = dockTabOf(layout.dockTab);
  return html`
    <div
      class="editor-view"
      data-sheet="${layout.sheetOpen ? 'open' : 'closed'}"
      style="${layoutVars(layout)}"
      onsplitstart="${handleSplit}"
      onsplitmove="${handleSplit}"
      onsplitend="${handleSplit}"
      onsplitkey="${handleSplit}"
      onsplitreset="${handleSplit}"
    >
      <app-editor-bar class="editor-view-bar"></app-editor-bar>
      <section
        class="editor-view-dock panel"
        aria-label="Panels"
        onmedia-transcript="${handleTranscript}"
      >
        <app-splitter
          class="editor-view-grip"
          data-pane="sheet"
          label="Resize the panel"
        ></app-splitter>
        <app-tabs
          class="editor-view-tabs"
          tabs="${TABS}"
          active="${tab}"
          label="Panels"
          panel-prefix="editor-dock-"
          ontabchange="${handleTab}"
        ></app-tabs>
        ${dockPanels(tab)}
      </section>
      <app-splitter
        class="editor-view-split-dock"
        data-pane="dock"
        orientation="vertical"
        label="Resize the side panel"
      ></app-splitter>
      <section class="editor-view-stage" aria-label="Preview">
        <video-preview></video-preview>
        <transport-controls></transport-controls>
      </section>
      <app-splitter
        class="editor-view-split-timeline"
        data-pane="timeline"
        label="Resize the timeline"
      ></app-splitter>
      <section class="editor-view-timeline" aria-label="Timeline">
        <timeline-panel></timeline-panel>
      </section>
      <app-tabs
        class="editor-view-tabbar"
        variant="bar"
        tabs="${TABS}"
        active="${layout.sheetOpen ? tab : ''}"
        label="Panels"
        panel-prefix="editor-dock-"
        ontabchange="${handleBarTab}"
      ></app-tabs>
      ${page.status === 'ready' ? html`` : veilTemplate()}
    </div>
    <export-dialog open="${page.exportOpen}" onclose="${handleExportClose}"></export-dialog>
  `;
}

/** @type {import('hybrids').Component<CompositionViewHost>} */
export default define({
  tag: 'composition-view',
  [router.connect]: { url: '/editor/:projectId/composition/:compositionId' },
  projectId: '',
  compositionId: { value: '', observe: openFromUrl },
  parentAdaptationId: '',
  parentAdaptationName: '',
  parentClipName: '',
  layout: store(AppState),
  page: watch(editorPageState),
  render: {
    value: (host) =>
      host.page.status === 'failed'
        ? failureTemplate(host.page, host.projectId, openFromUrl)
        : layoutTemplate(host),
    shadow: false,
    connect: () => () => leaveEditor(),
  },
});
