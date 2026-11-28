/**
 * What is connected, as the Create tab lists it: every generator with
 * whether it is there — and when not, why, in the server's words — and
 * what can narrate. Pure and isomorphic.
 * @module utils/generateUi/connectedView
 */

/** @typedef {import('./state.js').Connected} Connected */

/**
 * @typedef {Object} ConnectedRow
 * @property {string} id
 * @property {string} name - "ComfyUI", "Narration"
 * @property {boolean} on - It is there and can be used
 * @property {string} text - What it makes, or why it is not there
 */

const MAKES = { image: 'pictures', video: 'video' };
const ENGINES = {
  kokoro: 'Kokoro, on this machine',
  openai: 'a speech server',
  system: 'the voice of the operating system',
  command: 'a program of your own',
};

/**
 * @param {string[]} makes - Kinds, as the server names them
 * @returns {string} "pictures and video"
 */
function makesText(makes) {
  const named = (makes || []).map((kind) => MAKES[kind]).filter(Boolean);
  return named.length ? `makes ${named.join(' and ')}` : 'connected';
}

/**
 * @param {Connected} connected
 * @returns {ConnectedRow[]} The generators (the stand-in card is not one),
 *   then narration; empty until the server has answered
 */
export function connectedRows(connected) {
  if (!connected?.known) return [];
  const rows = connected.backends
    .filter((backend) => backend.id !== 'standin')
    .map((backend) => {
      const there = [makesText(backend.makes), backend.detail].filter(Boolean).join(' — ');
      return {
        ...{ id: backend.id, name: backend.name, on: backend.available === true },
        text: backend.available ? there : backend.reason || 'Not connected',
      };
    });
  const { speech } = connected;
  const voices = speech.voices.length === 1 ? '1 voice' : `${speech.voices.length} voices`;
  const engine = ENGINES[speech.engine] || speech.engine || 'ready';
  return [
    ...rows,
    {
      ...{ id: 'speech', name: 'Narration', on: speech.available },
      text: speech.available ? `${engine} — ${voices}` : speech.reason || 'No speech engine',
    },
  ];
}

/**
 * @param {Connected} connected
 * @returns {string} What the list amounts to, in a sentence
 */
export function connectedSummary(connected) {
  if (!connected?.known)
    return connected?.error
      ? `The server could not be asked what is connected: ${connected.error}`
      : 'Asking the server what is connected…';
  const on = connectedRows(connected).filter((row) => row.on);
  if (!on.length)
    return 'Nothing that generates is connected: everything added here is a stand-in until something is.';
  return `Connected: ${on.map((row) => row.name).join(', ')}.`;
}
