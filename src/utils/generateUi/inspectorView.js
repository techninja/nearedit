/**
 * What the inspector's "Generated" group shows for a selection, as data:
 * the generated clip (or clips) it is about, the one honest line of where
 * it stands, what would make it, the presets or voices to choose from, the
 * controls of the preset's knobs, and what else can be done — animate a
 * picture, give a start picture. The component only draws this. Pure and
 * isomorphic.
 * @module utils/generateUi/inspectorView
 */

import { generateState, isGeneratedClip } from '#utils/edl/index.js';
import { playingTake } from '#utils/generate/index.js';
import { paramControls } from '#utils/inspector/paramControls.js';
import { animator, makerFor, presetsOf, takesStart, wordsOf } from './can.js';
import { whatChanged } from './changed.js';
import { statusOf } from './clipStatus.js';

/** @typedef {import('#utils/inspector/model.js').InspectorModel} InspectorModel */
/** @typedef {import('./state.js').GenerateUi} GenerateUi */

/**
 * @typedef {Object} GenerateView
 * @property {string} clipId - The clip the group is about (the first one)
 * @property {string[]} clipIds - Every selected clip of its kind: a shared
 *   choice — the preset, the voice — goes to all of them
 * @property {string[]} waiting - Those of them that show a stand-in or are out of date
 * @property {any} clip
 * @property {'image'|'video'|'speech'} kind
 * @property {{ noun: string, title: string, icon: string }} words
 * @property {boolean} locked
 * @property {boolean} several - More than one clip: only what they share is shown
 * @property {boolean} checking - The server is being asked what is connected
 * @property {import('./state.js').SpeechStatus} speech - What can narrate, and its voices
 * @property {import('./clipStatus.js').ClipStatus} status
 * @property {import('./can.js').Maker} maker
 * @property {any[]} presets - Of the clip's kind; empty for narration
 * @property {import('#utils/inspector/paramControls.js').ParamControl[]} controls - The
 *   knobs of the preset in use
 * @property {boolean} start - The preset in use begins from a picture
 * @property {any} animate - The preset that can animate this picture; null for none
 * @property {boolean} another - A further take can be asked for: something
 *   was generated, and what made it is connected
 */

/**
 * @param {InspectorModel} model
 * @returns {import('#utils/inspector/targets.js').SelectedClip[]} The
 *   selected clips the group is about: generated, and of the first one's kind
 */
export function generatedOf(model) {
  const all = (model?.refs || []).filter((ref) => isGeneratedClip(ref.clip));
  return all.filter((ref) => ref.clip.generate.kind === all[0].clip.generate.kind);
}

/**
 * The take whose description is worth knowing: the playing one of a clip
 * that is out of date — what changed since it was made?
 * @param {InspectorModel} model
 * @returns {string} Its key; '' when the first clip is not out of date
 */
export function staleTakeKey(model) {
  const [first] = generatedOf(model);
  if (!first || generateState(first.clip) !== 'stale') return '';
  return playingTake(first.clip.generate)?.key || '';
}

/**
 * @param {InspectorModel} model
 * @param {GenerateUi} ui
 * @param {Record<string, any>|null} [from] - What the take named by
 *   `staleTakeKey` was made from, when it is known
 * @returns {GenerateView|null} null when no selected clip is a generated clip
 */
export function generateView(model, ui, from = null) {
  const subjects = generatedOf(model);
  if (!subjects.length) return null;
  const [{ clip }] = subjects;
  const block = clip.generate;
  const { connected, byClip } = ui;
  const maker = makerFor(connected, block);
  const knobs = maker.preset?.knobs || {};
  const labels = Object.fromEntries(
    Object.entries(knobs).map(([name, knob]) => [name, knob.label || name]),
  );
  const state = generateState(clip);
  const made = playingTake(block);
  const picture = block.kind === 'image' && made && !made.standIn;
  return {
    clipId: clip.clipId,
    clipIds: subjects.map((ref) => ref.clip.clipId),
    waiting: subjects
      .filter((ref) => generateState(ref.clip) !== 'ready')
      .map((ref) => ref.clip.clipId),
    clip,
    kind: block.kind,
    words: wordsOf(block.kind),
    locked: subjects.some((ref) => ref.track.locked),
    several: subjects.length > 1,
    checking: connected.checking,
    speech: connected.speech,
    status: statusOf(
      clip,
      byClip[clip.clipId],
      connected,
      from ? whatChanged(block, from, labels) : [],
    ),
    maker,
    presets: block.kind === 'speech' ? [] : presetsOf(connected, block.kind),
    controls: paramControls(knobs, block.settings, 'generate.settings'),
    start: takesStart(maker.preset),
    animate: picture && state === 'ready' ? animator(connected) : null,
    another: block.kind !== 'speech' && Boolean(made) && !made.standIn && maker.available,
  };
}
