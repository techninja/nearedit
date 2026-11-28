# Generated Speech — Narration from Text

Type what should be said, pick a voice, and get narration: a
[generated clip](./GENERATE.md) of kind `speech`. It is made on the user's
own machine by a small speech model that needs no graphics card, so —
unlike generated video — it is something every installation can have.

```text
text + voice + speed ─► key ─► a speech engine the user runs ─► a take: a sound
file with the time of every word ─► the clip plays it; captions and text-based
editing work on it at once
```

## In the document

A clip on an audio track:

```json
{ "sourceFile": "/project/.nearedit/generate/9a41….wav", "timelineStart": 0, "timelineEnd": 6.4,
  "generate": { "kind": "speech", "text": "Every edit starts with a cut.", "voice": "af_heart",
                "speed": 1, "engine": "kokoro", "key": "9a41…",
                "takes": [{ "key": "9a41…", "file": "/project/.nearedit/generate/9a41….wav",
                            "duration": 6.4, "engine": "kokoro" }], "take": 0 },
  "credit": { "provider": "generated", "creator": "Kokoro — af_heart", "generated": true } }
```

- Everything a generated clip is — a key, takes that are kept, a stand-in
  until it is made, nothing regenerated unless asked — holds here.
- **The length is a result, not a wish.** When a take arrives the clip
  takes its length; what follows on the timeline moves with it when ripple
  is on, and stays when it is off. A stand-in's length is estimated from
  the text at a reading speed.
- **One paragraph, one clip.** `insertSpeech(edl, text, { voice, time })`
  splits a script at its paragraphs and lays the clips end to end, so
  changing one sentence regenerates one paragraph.
- **The words are known.** The engine's own timing of each word is written
  into the take's sidecar as a transcript — with the words as they were
  typed, not as a recogniser would hear them. So
  [captions](./CAPTIONS.md) can be switched on at once, the transcript
  panel shows the script, and cutting by words works. An engine that gives
  no timing has it worked out by the transcriber when there is one, and
  otherwise spread by the length of the words.

## Engines

| Engine | Setting | |
| ------ | ------- | --- |
| `kokoro` | `SPEECH_PYTHON`, `SPEECH_MODEL` | Built in: `workers/speech.py` runs the Kokoro model (82 million parameters, Apache 2.0) with `onnxruntime` on the processor. `npm run install-speech` fetches the model and its voices and says whether the Python it will use is ready. NearEdit downloads nothing by itself |
| `openai` | `SPEECH_URL`, `SPEECH_API_KEY`, `SPEECH_MODEL` | Any server that answers `/v1/audio/speech` — the local ones (Kokoro-FastAPI, Speaches, LocalAI …) or a hosted one |
| `system` | — | The voice the operating system has (`say`, `espeak-ng`, Windows speech), when there is one: plain, but nothing to install |
| `command` | `SPEECH_COMMAND` | A program of the user's: text and settings in, a sound file out |

`SPEECH_PROVIDER` chooses; left alone, the first that is ready in the order
above. `GET /speech/voices` lists the voices of the engine in use (id,
name, language), and a voice can be heard on a sample line before it is
chosen.

## Server

| Method | Route | Purpose |
| ------ | ----- | ------- |
| GET | `/speech/status` | `{ available, engine, reason }` — what is missing and how to get it |
| GET | `/speech/voices` | `{ voices: [{ id, name, language }] }` |
| POST | `/speech/sample` | `{ voice }` → a short sample of that voice |

Speech is generated through `POST /generate` like every generated clip.

## Limits

- **No voice cloning.** The voices are the ones an engine ships; NearEdit
  offers no way to imitate a particular person.
- A voice reads what is written: no direction of tone beyond speed and
  punctuation.
- English first; other languages as the engine in use supports them.
- Generated speech is marked as generated in the credits.
