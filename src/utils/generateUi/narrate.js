/**
 * Narrate a script: paste or type what should be said, and every
 * paragraph becomes a clip of generated speech on a voice track, end to
 * end from the edit cursor, with captions on — one undo step. Each clip
 * has its stand-in from the first moment (silence of the length the text
 * takes at a reading speed) and is generated straight away when a speech
 * engine is there. Contract: docs/app-spec/SPEECH.md.
 * @module utils/generateUi/narrate
 */

import { store } from 'hybrids';
import ProjectState from '#store/ProjectState.js';
import { captionInfo, estimateSpeech, insertSpeech, setCaptions } from '#utils/edl/index.js';
import { splitParagraphs } from '#utils/edl/index.js';
import { newClipIds } from '#utils/edl/selection.js';
import { edit, getDoc } from '#utils/editor/session.js';
import { getView, setSelection } from '#utils/editor/view.js';
import { describe } from '#utils/generate/index.js';
import { makerFor } from './can.js';
import { connected } from './connected.js';
import { needFor, nextText, placeText } from './createActions.js';
import { requestCard } from './request.js';
import { generateClips } from './runtime.js';

/** @typedef {import('./createActions.js').Added} Added */

/**
 * What a script would become, for the line under the box.
 * @param {string} script
 * @param {number} [speed=1]
 * @returns {{ paragraphs: number, seconds: number }} `seconds`: about how
 *   long it takes to say, by the stand-ins' own estimate
 */
export function scriptFacts(script, speed = 1) {
  const paragraphs = splitParagraphs(script);
  const seconds = paragraphs.reduce((total, text) => total + estimateSpeech(text, speed), 0);
  return { paragraphs: paragraphs.length, seconds };
}

/**
 * Add a script as narration at the edit cursor.
 * @param {{ text: string, voice?: string, speed?: number, captions?: boolean }} wish -
 *   `captions` (default on): switch captions on for the new clips
 * @returns {Promise<Added>}
 */
export async function addNarration(wish) {
  const { voice = '', speed = 1, captions = true } = wish;
  const paragraphs = splitParagraphs(wish.text);
  if (!paragraphs.length)
    return { clipIds: [], generating: false, message: 'Type what should be said first' };
  const view = getView();
  const time = view.cursorPosition || 0;
  const { projectId } = store.get(ProjectState);
  // The stand-ins first, so that every clip is sound from the first moment.
  const takes = await Promise.all(
    paragraphs.map((text) => {
      const description = describe({ kind: 'speech', text, voice, speed });
      return requestCard(projectId, needFor(description, estimateSpeech(text, speed))).catch(
        (err) => void console.warn('[generate] no stand-in for a paragraph:', err?.message || err),
      );
    }),
  );
  const before = getDoc();
  const inserted = insertSpeech(before, wish.text, { voice, speed, time, takes });
  const clipIds = newClipIds(before, inserted);
  const next = captions ? setCaptions(inserted, clipIds, true) : inserted;
  if (!clipIds.length || !edit(() => next))
    return { clipIds: [], generating: false, message: 'The narration could not be added' };
  setSelection(clipIds, { expand: false });
  const status = await connected();
  const maker = makerFor(status, { kind: 'speech' });
  if (maker.available) generateClips(clipIds);
  const count = clipIds.length;
  const what = count === 1 ? 'narration' : `${count} narration clips`;
  const captioned = clipIds.every((id) => captionInfo(next, id).on) ? ', captions on' : '';
  return {
    ...{ clipIds, generating: maker.available },
    message: `Added ${what} ${placeText(next, clipIds[0])}${captioned} — ${nextText(maker, status.known, count)}`,
  };
}
