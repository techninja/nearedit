/**
 * Saying that a take arrived or that one failed: a toast, and a desktop
 * notification for a person who is looking at another tab — a generation
 * takes minutes, so they usually are. A take that was found already made
 * is not news. The export dialog, when it shows what a render would be,
 * is brought up to date.
 * @module utils/generateUi/announce
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { exportState, refreshPlan } from '#utils/ui/exportController.js';
import { notifyIfHidden } from '#utils/ui/notify.js';
import { showToast } from '#utils/ui/toast.js';
import { wordsOf } from './can.js';

/** Words of a description shown in a message. */
const SHOWN = 48;

/**
 * @param {Record<string, any>} generate - A description
 * @returns {string} The start of its words, in quotes
 */
export function quoted(generate) {
  const words = String(generate?.prompt ?? generate?.text ?? '')
    .split('\n')[0]
    .trim();
  return `“${words.length > SHOWN ? `${words.slice(0, SHOWN - 1).trimEnd()}…` : words}”`;
}

/**
 * What to say about a request that ended.
 * @param {{ need: { generate: Record<string, any>, clipId: string }, made?: any, error?: string }} ended
 * @returns {{ kind: 'success'|'error', title: string, detail: string }|null} null:
 *   nothing worth saying
 */
export function outcome({ need, made, error }) {
  const { noun } = wordsOf(need.generate.kind);
  const what = quoted(need.generate);
  if (error) return { kind: 'error', title: `No ${noun} of ${what}`, detail: error };
  if (!made || made.cached) return null;
  const title = `${noun[0].toUpperCase()}${noun.slice(1)} ready`;
  return { kind: 'success', title, detail: [what, made.note].filter(Boolean).join(' — ') };
}

/**
 * The export dialog shows what a render would be; with a new take that has
 * just changed. (Only once the dialog has been opened for this document,
 * and not while it shows a render.)
 */
function refreshExport() {
  const { adaptationId, job, result } = exportState.get();
  if (adaptationId && adaptationId === store.get(ProjectState).adaptationId && !job && !result)
    refreshPlan();
}

/** @type {NonNullable<import('./flight.js').LifecycleDeps['announce']>} */
export function announce(ended) {
  if (!ended.error) refreshExport();
  const said = outcome(ended);
  if (!said) return;
  showToast(said);
  if (said.kind === 'success')
    notifyIfHidden({
      ...{ title: `NearEdit — ${said.title}`, body: said.detail },
      tag: `generate:${ended.need.clipId}`,
    });
}
