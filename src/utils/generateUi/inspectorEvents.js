/**
 * Behaviour of the inspector's "Generated" group (`<generate-inspector>`):
 * every field edits the description of the selected generated clips —
 * `updateGenerate`, one undo step for one interaction — and marks them out
 * of date; nothing is generated until Generate is pressed. The buttons ask
 * for a take, cancel one, roll another seed, and turn a picture into a clip.
 * @module utils/generateUi/inspectorEvents
 */

import { updateClip, updateGenerate } from '#utils/edl/index.js';
import { edit } from '#utils/editor/session.js';
import { newSeed, playingTake } from '#utils/generate/index.js';
import { cancelEdit, commitEdit, finishEdit, liveEdit } from '#utils/inspector/gesture.js';
import { checkConnected } from './connected.js';
import { generatedOf } from './inspectorView.js';
import { cancelGenerate, generateClips } from './runtime.js';

/**
 * @typedef {Object} GenerateInspectorHost
 * @property {import('#utils/inspector/model.js').InspectorModel} model
 * @property {import('./state.js').GenerateUi} ui
 * @property {import('./meta.js').TakeMeta} metas
 * @property {{ projectId: string }} project
 * @property {boolean} listening - The group hears its fields
 */

/** @typedef {GenerateInspectorHost & HTMLElement} Host */

/** Fields that belong to one clip: with several selected they are not shown, and not written. */
const OWN = ['prompt', 'text', 'seed', 'start'];

/** @type {(host: Host) => string[]} The clips a shared choice goes to */
const idsOf = (host) => generatedOf(host.model).map((ref) => ref.clip.clipId);

/**
 * Write a field of the description: `generate.<field>`, or one knob of the
 * preset, `generate.settings.<knob>`.
 * @param {Host} host
 * @param {string} name
 * @param {any} value
 * @param {'live'|'commit'} phase
 * @param {Element|null} [element]
 * @returns {boolean} True when the document changed
 */
export function writeField(host, name, value, phase, element = null) {
  const [, field, knob] = name.split('.');
  const ids = OWN.includes(field) ? idsOf(host).slice(0, 1) : idsOf(host);
  const patch = field === 'settings' ? { settings: { [knob]: value } } : { [field]: value };
  /** @type {(doc: any) => any} */
  const operation = (doc) => ids.reduce((next, id) => updateGenerate(next, id, patch), doc);
  if (phase !== 'live') return commitEdit(name, operation);
  liveEdit(name, operation, element);
  return true;
}

/**
 * A field changed (`field-change` of a control named `generate.…`).
 * @param {Host} host
 * @param {CustomEvent<import('#utils/inspector/fieldEvents.js').FieldChangeDetail>} event
 */
export function handleField(host, event) {
  const { name, value, phase } = event.detail;
  event.stopPropagation();
  if (phase === 'cancel') return cancelEdit();
  writeField(host, name, value, phase, /** @type {Element} */ (event.target));
}

/** The words were changed (the box lost the keyboard). @param {Host} host @param {Event} event */
export function handleWords(host, event) {
  const box = /** @type {HTMLTextAreaElement} */ (event.target);
  event.stopPropagation();
  writeField(host, box.dataset.name, box.value, 'commit');
}

/**
 * Keys in a words box stay there: Escape puts back what the clip says,
 * Ctrl or Cmd + Enter takes the words and generates.
 * @param {Host} host
 * @param {KeyboardEvent} event
 */
export function handleWordKeys(host, event) {
  const box = /** @type {HTMLTextAreaElement} */ (event.target);
  event.stopPropagation();
  if (event.key === 'Escape') {
    const [, field] = box.dataset.name.split('.');
    box.value = String(generatedOf(host.model)[0]?.clip.generate[field] ?? '');
    box.blur();
  } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    writeField(host, box.dataset.name, box.value, 'commit');
    handleGenerate(host);
  } else if (event.key === 'Enter' && box.tagName === 'INPUT') box.blur();
}

/** Generate what the selected clips lack. @param {Host} host */
export function handleGenerate(host) {
  finishEdit();
  generateClips(idsOf(host));
}

/** Stop generating. @param {Host} host */
export function handleCancel(host) {
  for (const clipId of idsOf(host)) cancelGenerate(clipId);
}

/** Another seed: the clip is then out of date. @param {Host} host */
export function handleRoll(host) {
  writeField(host, 'generate.seed', newSeed(), 'commit');
}

/** Another take: a new seed, generated at once. @param {Host} host */
export function handleAnother(host) {
  handleRoll(host);
  generateClips(idsOf(host).slice(0, 1));
}

/**
 * Animate this picture: the clip becomes a video that begins from the
 * picture it plays, made by the preset that can do that. The picture keeps
 * playing until the video is there. One undo step.
 * @param {Host} host
 * @param {Event} event
 */
export function handleAnimate(host, event) {
  const { preset } = /** @type {HTMLElement} */ (event.currentTarget).dataset;
  const [first] = generatedOf(host.model);
  const start = playingTake(first?.clip.generate)?.file;
  if (!first || !start) return;
  const { clipId } = first.clip;
  finishEdit();
  // A video moves by itself: the slow move over the still goes.
  const changed = edit((doc) =>
    updateClip(updateGenerate(doc, clipId, { kind: 'video', preset, start }), clipId, {
      transform: { kenBurns: { enabled: false } },
    }),
  );
  if (changed) generateClips([clipId]);
}

/** Have the server ask every generator again. */
export function handleCheck() {
  checkConnected(true);
}
