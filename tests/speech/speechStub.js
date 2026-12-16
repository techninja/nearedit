/**
 * A stand-in for a server that answers `/v1/audio/speech` — and, so that
 * the timing of words can be followed all the way, `/v1/audio/transcriptions`
 * as a recogniser would: it "hears" the words it last spoke, in lower case
 * and without their marks, a quarter of a second each. Written to the
 * interface OpenAI documents (`{ model, input, voice, response_format,
 * speed }` in, the sound out) and to Kokoro-FastAPI's voice list. Not a
 * test file itself.
 * @module tests/speech/speechStub
 */

import { createServer } from 'node:http';

/** Seconds of sound the stub makes for each word. */
export const WORD_SECONDS = 0.25;

/**
 * A WAV file with a tone.
 * @param {number} seconds
 * @param {number} [rate]
 * @returns {Buffer}
 */
export function toneWav(seconds, rate = 16000) {
  const samples = Math.max(1, Math.round(seconds * rate));
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++)
    data.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 200 * i) / rate)), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/**
 * Start the stand-in.
 * @returns {Promise<{ url: string, asked: any[], heard: number, keys: string[],
 *   behave: { voices: any, status: number, garbage: boolean, hear: (words: string[]) => string[] },
 *   close: () => Promise<void> }>} `asked`: the bodies `/v1/audio/speech` got;
 *   `behave.voices`: what the voice list answers (null: it has none);
 *   `behave.status`: answer speech with this instead of 200;
 *   `behave.hear`: what the recogniser makes of the words that were spoken
 */
export async function startSpeechStub() {
  /** @type {any[]} */
  const asked = [];
  /** @type {string[]} */
  const keys = [];
  const state = { url: '', asked, keys, heard: 0 };
  const behave = {
    voices: /** @type {any} */ ({ voices: ['af_heart', { id: 'af_bella', name: 'Bella' }] }),
    status: 200,
    garbage: false,
    hear: (/** @type {string[]} */ words) =>
      words.map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '')),
  };
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const json = (/** @type {number} */ status, /** @type {any} */ body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    keys.push(String(req.headers.authorization || ''));
    if (req.url === '/v1/models') return json(200, { data: [{ id: 'kokoro' }] });
    if (req.url === '/v1/audio/voices')
      return behave.voices ? json(200, behave.voices) : json(404, { detail: 'Not Found' });
    if (req.url === '/v1/audio/speech' && req.method === 'POST') {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      asked.push(body);
      if (behave.status !== 200)
        return json(behave.status, { error: { message: `voice ${body.voice} not found` } });
      const words = String(body.input).split(/\s+/).filter(Boolean);
      const sound = toneWav((words.length * WORD_SECONDS) / (body.speed || 1));
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      return res.end(behave.garbage ? Buffer.from('<html>not a sound</html>') : sound);
    }
    if (req.url === '/v1/audio/transcriptions' && req.method === 'POST') {
      state.heard++;
      const spoken = String(asked.at(-1)?.input || '')
        .split(/\s+/)
        .filter(Boolean);
      const words = behave.hear(spoken).map((word, i) => ({
        ...{ word, start: i * WORD_SECONDS, end: (i + 1) * WORD_SECONDS - 0.05 },
      }));
      return json(200, { language: 'english', words, segments: [] });
    }
    json(404, { detail: 'Not Found' });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(null)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  const close = () =>
    new Promise((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  return Object.assign(state, { url: `http://127.0.0.1:${port}`, behave, close });
}
