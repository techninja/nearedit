/**
 * Asking for Create ▸ Generate from elsewhere: a command — or a shortcut —
 * brings the Create tab forward on its Generate section, on a picture or
 * on narration, with the keyboard in the box. `<generate-create>` follows
 * `createIntent`.
 * @module utils/generateUi/intent
 */

import { setAppState } from '#store/AppState.js';
import { createObservable } from '#utils/ui/observable.js';

/**
 * What a command asked Create ▸ Generate to show: `<generate-create>`
 * follows it.
 * @type {import('#utils/ui/observable.js').Observable<{ kind: string, serial: number }>}
 */
export const createIntent = createObservable({ kind: '', serial: 0 });

/**
 * Bring Create ▸ Generate forward, on a kind, with the keyboard in its box.
 * @param {'image'|'video'|'speech'} kind
 */
export function openGenerate(kind) {
  setAppState({ dockTab: 'create', sheetOpen: true });
  createIntent.set({ kind, serial: createIntent.get().serial + 1 });
  // Two frames: one for the tab to show, one for the section to be there.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const panel = /** @type {any} */ (document.querySelector('create-panel'));
      if (panel) panel.section = 'generate';
      requestAnimationFrame(() =>
        /** @type {HTMLElement|null} */ (
          document.querySelector('generate-create textarea')
        )?.focus(),
      );
    }),
  );
}
