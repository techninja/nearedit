/**
 * A short sample of a voice, to hear before choosing it (`POST
 * /speech/sample`). The server keeps what it made, so asking twice costs
 * once; the page keeps the address of each sample it has heard.
 * Contract: docs/app-spec/SPEECH.md § Server.
 * @module utils/generateUi/voiceSample
 */

import { audioUrl } from '#utils/playback/mediaUrl.js';
import { reasonOf } from './request.js';
import { listenTo } from './listen.js';

/** @type {Map<string, string>} Voice → where its sample plays from */
const heard = new Map();

/**
 * Fetch the sample of a voice. The server may answer with the sound
 * itself, or say where it is (`{ url }`, or `{ file }` — a media path).
 * @param {string} voice - A voice id
 * @returns {Promise<string>} An address an `<audio>` can play
 * @throws {Error} With the server's reason
 */
export async function voiceSample(voice) {
  if (heard.has(voice)) return heard.get(voice);
  const res = await fetch('/api/speech/sample', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voice }),
  });
  const type = res.headers.get('Content-Type') || '';
  if (res.ok && !type.includes('json')) {
    const url = URL.createObjectURL(await res.blob());
    heard.set(voice, url);
    return url;
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(reasonOf({ message: body.error || `No sample (${res.status})`, body }));
  const url = typeof body.url === 'string' ? body.url : body.file ? audioUrl(body.file) : '';
  if (!url) throw new Error('The server gave no sample of this voice');
  heard.set(voice, url);
  return url;
}

/** Hear the sample of a voice, or stop it. @param {string} voice @returns {Promise<void>} */
export const hearVoice = (voice) => listenTo(`voice:${voice}`, () => voiceSample(voice));

/** Forget the samples (tests). */
export function resetSamples() {
  for (const url of heard.values()) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  heard.clear();
}
