/**
 * What Create ▸ Generate shows for the kind that is chosen, as data: what
 * the box is called, what the button says, whether anything connected can
 * make it — and when not, why, and that a stand-in is added instead — and
 * what a script would become. The component only draws this. Pure and
 * isomorphic.
 * @module utils/generateUi/createView
 */

import { formatDuration } from '#utils/ui/format.js';
import { makerFor, presetForNew, presetsOf, takesStart, wordsOf } from './can.js';
import { scriptFacts } from './narrate.js';

/** The three things a person can ask for. */
export const CREATE_KINDS = Object.freeze([
  { kind: 'image', label: 'Picture', icon: 'image' },
  { kind: 'video', label: 'Clip', icon: 'film' },
  { kind: 'speech', label: 'Narration', icon: 'mic' },
]);

const BOXES = {
  image: { label: 'Describe the picture', hint: 'For example: a foggy pine forest at dawn' },
  video: { label: 'Describe the clip', hint: 'For example: waves rolling onto a beach, slow pan' },
  speech: {
    label: 'What should be said',
    hint: 'Type or paste a script. An empty line starts a new clip.',
  },
};
const MISSING = {
  image: 'Nothing connected can make a picture yet',
  video: 'Nothing connected can make video yet',
  speech: 'No speech engine is set up yet',
};
const STANDS_IN = {
  image: 'It is added as a stand-in — a card with your words — to place, time and cut around.',
  video: 'It is added as a stand-in — a card with your words — to place, time and cut around.',
  speech:
    'It is added as a stand-in — silence as long as the text takes to say — with its captions.',
};

/**
 * @typedef {Object} CreateView
 * @property {'image'|'video'|'speech'} kind
 * @property {string} noun - "picture", "clip", "narration"
 * @property {string} label - What the box is called
 * @property {string} hint - An example, shown in the empty box
 * @property {import('./can.js').Maker} maker
 * @property {boolean} can - Something connected can make it (or the server has not said yet)
 * @property {{ title: string, reason: string, then: string }|null} cannot - What
 *   to say when nothing can
 * @property {any[]} presets - To choose from; empty when there is no choice
 * @property {string} action - What the button says
 * @property {boolean} wantsStart - The preset needs a start image
 * @property {string} lengthNote - A clip longer than the preset makes
 * @property {string} scriptNote - What a script would become
 */

/**
 * @param {{ kind: string, script: string, seconds: number, preset: string }} form
 * @param {import('./state.js').Connected} connected
 * @returns {CreateView}
 */
export function createView(form, connected) {
  const kind = /** @type {CreateView['kind']} */ (form.kind in BOXES ? form.kind : 'image');
  const { noun } = wordsOf(kind);
  const maker = makerFor(connected, { kind, preset: form.preset || presetForNew(connected, kind) });
  const can = maker.available || !connected.known;
  const presets = kind === 'speech' ? [] : presetsOf(connected, kind);
  const most = maker.preset?.limits?.maxSeconds || 0;
  const facts = kind === 'speech' ? scriptFacts(form.script) : { paragraphs: 0, seconds: 0 };
  const about = `about ${formatDuration(facts.seconds)}`;
  return {
    ...{ kind, noun, ...BOXES[kind], maker, can },
    cannot: can ? null : { title: MISSING[kind], reason: maker.reason, then: STANDS_IN[kind] },
    wantsStart: kind === 'video' && takesStart(maker.preset),
    presets: presets.length > 1 || form.preset ? presets : [],
    action: can ? `Generate ${noun}` : `Add ${noun} as a stand-in`,
    lengthNote:
      kind === 'video' && can && most > 0 && form.seconds > most
        ? `“${maker.preset.name}” makes at most ${most} s: the clip will be that long.`
        : '',
    scriptNote:
      facts.paragraphs > 1
        ? `${facts.paragraphs} paragraphs → ${facts.paragraphs} clips, one after another, ${about}`
        : facts.paragraphs === 1
          ? `One clip, ${about}. An empty line starts another.`
          : '',
  };
}
