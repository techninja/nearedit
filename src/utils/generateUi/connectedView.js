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
 * @property {'picture'|'speech'} group - What it makes: pictures and video, or narration
 * @property {string} name - "ComfyUI", "Kokoro (built in)"
 * @property {boolean} on - It is there and can be used
 * @property {string} text - What it makes, or why it is not there
 */

const MAKES = { image: 'pictures', video: 'video' };

/**
 * @param {string[]} makes - Kinds, as the server names them
 * @returns {string} "makes pictures and video"
 */
function makesText(makes) {
  const named = (makes || []).map((kind) => MAKES[kind]).filter(Boolean);
  return named.length ? `makes ${named.join(' and ')}` : 'connected';
}

/**
 * What can narrate: the engine in use with its voices; while there is
 * none, every engine with what it lacks.
 * @param {import('./state.js').SpeechStatus} speech
 * @returns {ConnectedRow[]}
 */
function speechRows(speech) {
  /** @type {'speech'} */
  const group = 'speech';
  const count = speech.voices.length;
  const voices = count === 1 ? '1 voice' : count ? `${count} voices` : 'ready';
  const used = speech.engines.find((engine) => engine.id === speech.engine);
  // (An engine's detail is its program and versions: the server's status says it, not this list.)
  if (speech.available) {
    const [id, name] = [speech.engine || 'speech', used?.name || 'Narration'];
    return [{ id, group, name, on: true, text: voices }];
  }
  if (!speech.engines.length)
    return [
      {
        id: 'speech',
        group,
        name: 'Narration',
        on: false,
        text: speech.reason || 'No speech engine',
      },
    ];
  return speech.engines.map((engine) => ({
    ...{ id: `speech-${engine.id}`, group, name: engine.name, on: false },
    text: engine.reason || 'Not set up',
  }));
}

/**
 * @param {Connected} connected
 * @returns {ConnectedRow[]} The generators (the stand-in card is not one),
 *   then what narrates; empty until the server has answered
 */
export function connectedRows(connected) {
  if (!connected?.known) return [];
  /** @type {ConnectedRow[]} */
  const rows = connected.backends
    .filter((backend) => backend.id !== 'standin')
    .map((backend) => {
      const there = [makesText(backend.makes), backend.detail].filter(Boolean).join(' — ');
      return {
        ...{ id: backend.id, group: 'picture', name: backend.name },
        ...{ on: backend.available === true },
        text: backend.available ? there : backend.reason || 'Not connected',
      };
    });
  return [...rows, ...speechRows(connected.speech)];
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
