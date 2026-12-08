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

**What was run, and what was not.** The built-in engine ran for real where
this was built: the Kokoro model on four shared processor cores, through
the job, the routes, the command line and a rendered film with captions.
Nobody there could listen, so everything was *measured* instead — a
recogniser transcribed what was generated, levels and spectra were read
([Measured](#measured)). **No person has heard any of it.** The operating
system's voice ran for real with `espeak-ng`; `say` (macOS) and Windows
speech were written to their documentation and not run. A server that
answers `/v1/audio/speech` was proved against a stand-in server only.
Finishing those: [GENERATE-SETUP.md](./GENERATE-SETUP.md#speech).

## In the document

A clip on an audio track:

```json
{ "sourceFile": "/project/.nearedit/generate/9a41….wav", "timelineStart": 0, "timelineEnd": 6.4,
  "generate": { "kind": "speech", "text": "Every edit starts with a cut.", "voice": "af_heart",
                "speed": 1, "engine": "", "key": "9a41…",
                "takes": [{ "key": "9a41…", "file": "/project/.nearedit/generate/9a41….wav",
                            "seed": 0, "backend": "kokoro", "standIn": false, "width": 0,
                            "height": 0, "duration": 6.4, "model": "Kokoro — af_heart",
                            "license": "Apache 2.0",
                            "basis": "kokoro|kokoro-beb0d1848dee/0.6.1/w1|0x0|0f@0|" }],
                "take": 0 },
  "credit": { "title": "AI-generated voice", "creator": "Kokoro — af_heart",
              "provider": "generated", "license": "Apache 2.0" } }
```

- **The description** is `text` (up to 20 000 characters), `voice` (an id
  of the engine's; `""` is the default voice), `speed` (0.5 to 2) and
  `engine` (`""` lets the server choose). Everything a generated clip is
  — a key, takes that are kept, a stand-in until it is made, nothing
  regenerated unless asked — holds here. A take is a generated clip's
  take: what made it is `backend` — the engine's id.
- **The key** is made from the description and the engine: its id and its
  revision (for the built-in one: the model's digest, the library's
  version, the worker's version). A clip that names no voice gets the
  default, and which voice that was is part of the key.
- **The length is a result, not a wish.** When a take arrives the clip
  takes its length. Narration that follows it closely on its track — each
  clip starting within a second of the end of the one before — moves with
  its end, so paragraphs laid end to end stay end to end and never talk
  over each other. Whether the *other* tracks move is the caller's choice:
  `ripple`. A clip somebody trimmed keeps its trim; narration nothing was
  made for yet is as long as a guess, and its first take decides.
- **One paragraph, one clip.** `insertSpeech(edl, script, { voice, time })`
  splits a script at its paragraphs and lays the clips end to end, so
  changing one sentence makes one paragraph out of date — and only that
  one is spoken again.
- **A stand-in from the first moment**: silence as long as the text takes
  at a reading speed (`estimateSpeech`), with the words where they are
  expected — so the script is in the transcript panel, and captions can be
  laid out, before anything is spoken.
- **The words are known.** Every take has a transcript in its sidecar, in
  the shape the transcribers write (`transcript`, `segments`, `language`,
  `transcriptProvider`) — with the words **as they were typed**, marks and
  all, not as a recogniser would spell them. So [captions](./CAPTIONS.md)
  can be switched on at once, the transcript panel shows the script, and
  cutting by words works. Where the times come from: [The words](#the-words).
- The clip's `credit` says that the voice was generated and names the
  engine and the voice (`provider: "generated"`, see [STOCK.md](./STOCK.md)).

The operations — `insertSpeech`, and `updateGenerate`, `attachTake`,
`chooseTake`, `removeTake`, `generateNeeds` of every generated clip — are
in [EDL-OPERATIONS.md](./EDL-OPERATIONS.md#generated-clips).

## Engines

| Engine | Setting | |
| ------ | ------- | --- |
| `kokoro` | `SPEECH_PYTHON`, `SPEECH_MODEL`, `SPEECH_VOICES` | Built in: `workers/speech.py` runs the Kokoro model (82 million parameters, Apache 2.0) with the `kokoro-onnx` library on the processor, and times every word itself |
| `openai` | `SPEECH_URL`, `SPEECH_API_KEY`, `SPEECH_MODEL` | Any server that answers `POST /v1/audio/speech` — the local ones (Kokoro-FastAPI, Speaches, LocalAI …) or a hosted one |
| `system` | — | The voice the operating system has: `espeak-ng` where it is installed, `say` on macOS, Windows speech. Plain, but nothing to install |
| `command` | `SPEECH_COMMAND` | A program of the user's: text and settings in, a sound file out |

`SPEECH_PROVIDER` chooses (`kokoro`, `openai`, `system`, `command`, or
`none`); left alone (`auto`), the first that is ready in the order above.
A clip may name an engine of its own (`generate.engine`). One interface
(`src/api/speech/engines/types.js`): `state()` says whether the engine is
there, what is missing, which voices it has and whether it times words;
`speak({ text, voice, speed }, { dir, signal, onProgress })` writes one
sound file. Whatever an engine writes is brought to 16-bit PCM in a WAV
file. NearEdit downloads nothing by itself.

### kokoro — the built-in voice

Two things, once:

```bash
python3 -m venv ~/nearedit-env                 # Python 3.10 to 3.13
~/nearedit-env/bin/pip install kokoro-onnx     # brings onnxruntime, numpy, phonemizer, espeak-ng
npm run install-speech                         # the model (326 MB) and its voices (28 MB)
```

```ini
SPEECH_PYTHON=/home/me/nearedit-env/bin/python3   # default: CUTOUT_PYTHON, FASTER_WHISPER_PYTHON, else python3
```

`npm run install-speech` downloads `kokoro-v1.0.onnx` and `voices-v1.0.bin`
— the files `kokoro-onnx` publishes with its releases — into
`<NEAREDIT_DATA_DIR>/models/`, checks their size and SHA-256, loads them
once with the Python above and says whether speech is ready, or what is
missing, with the command to run. Exit status 0 ready, 3 the files are
there and the Python side is not, 1 the download failed; `--force`
downloads again, `--model-url` and `--voices-url` take the files from a
mirror. `GET /speech/status` says the same at any time.

**What the worker does.** The text is turned into phonemes by espeak-ng
and spoken by the model, which reports how long each phoneme lasts. A
text longer than 400 characters is spoken in passages that end with a
sentence, 0.3 s apart — beyond that length the model starts to rush.
Which phonemes belong to which typed word is found by phonemizing every
word alone and lining those phonemes up with the passage's: in a
sentence, words lose their stress, run together ("of the") or are read
out ("1998"). A word ends where its sound stops, not where the breath
after it does. Two things are done to the sound: what the model puts
under 20 Hz is taken out (while it speaks, its sound sits about 3 % of
full scale above zero — a third of its power, none of it audible), and
the whole is brought to one loudness, about −23 LUFS, because the voices
differ by 5 dB among themselves.

**Voices.** 41 of the model's 54: American and British English (28),
Spanish, French, Hindi, Italian and Brazilian Portuguese — the languages
espeak-ng writes the phonemes for that the model was trained on. The
Japanese and Mandarin voices need another phonemizer and are not offered.
`GET /speech/voices` lists them best first, with the grade the model's
own card gives each (`af_heart` A, `af_bella` A−, most others C or D);
the default is `af_heart`, or `SPEECH_VOICE`. Only the English voices
were measured; French, Spanish, Italian and Portuguese were tried with
two sentences each (the transcriber gave the text back but for one word
boundary in each), Hindi not at all.

**It reads what is written.** Numbers and marks are read as espeak-ng
reads them: `$5` as "dollar five", `16:9` as "sixteen nine", `i.e.`
letter by letter. Write such things out — "five dollars", "that is".

**Licences of what it uses** — none of it is part of NearEdit; `pip` and
`npm run install-speech` put it on the user's machine, and the worker
runs it as a separate program:

| Piece | Licence |
| ----- | ------- |
| Kokoro v1.0, the model and its voices (hexgrad/Kokoro-82M; ONNX export of kokoro-onnx, release `model-files-v1.1`) | Apache 2.0. The model card names CC BY audio in its training data: SIWIS (CC BY 4.0) behind the French voice `ff_siwis`, Koniwa (CC BY 3.0) behind Japanese voices that are not offered here |
| `kokoro-onnx` 0.6.1 | MIT |
| `onnxruntime` | MIT |
| `numpy` | BSD-3-Clause |
| `phonemizer` | GPL-3.0-or-later |
| espeak-ng, in the `espeakng-loader` wheel | GPL-3.0-or-later (the loader states no licence of its own) |

The 8-bit model of the same release (`kokoro-v1.0.int8.onnx`, 114 MB)
was two to five times slower on this processor than the full one; point
`SPEECH_MODEL` at it only where disk space matters more.

### openai — a speech server

`POST <SPEECH_URL>/v1/audio/speech` with `{ model, input, voice,
response_format: "wav", speed }`, as OpenAI documents it; the answer is
the sound. `SPEECH_MODEL` is the model's name as the server knows it
(default `tts-1`; a path to an `.onnx` file is the built-in engine's and
is ignored here). Voices are those `GET /v1/audio/voices` lists where a
server has that (Kokoro-FastAPI); for `api.openai.com` the documented
ones; otherwise none are listed and the voice is typed. The interface
says nothing about when a word is heard.

### system — the computer's own voice

The first that is found: on macOS `say`, on Windows `System.Speech`
through PowerShell, and anywhere `espeak-ng`. Each is asked for its
voices and told to read a text file into a sound file at a rate of
175 words a minute times the speed. None says when a word is heard.

### command — a program of your own

`SPEECH_COMMAND`, protocol version 1 — the one
[`GENERATE_COMMAND`](./GENERATE.md#generators) speaks, for sound. The
program is started once for each request, without a shell, with one JSON
object on its standard input:

- asked what it is, `{ "nearedit": 1, "probe": true }`, it prints one line
  `{ "kinds": ["speech"], "model": "…", "license": "…", "voices": ["id", …
  or { "id", "name", "language" }] }` and exits with 0, within 20 seconds;
- asked to speak, `{ "nearedit": 1, "kind": "speech", "text", "voice",
  "speed", "output" }`, it writes one sound file — `output` plus `.wav`,
  `.mp3`, `.flac`, `.ogg` or `.m4a` — and exits with 0;
- while it works it may print lines `{ "progress": 0…1, "message": "…" }`,
  and at the end a line naming `"model"`, `"license"`, `"note"` and
  `"words"`: `[{ "word", "start", "end" }]`, one for each typed word, when
  it knows the times;
- it fails by exiting with another code — the last lines of its standard
  error are the reason; cancelled, it gets SIGTERM, then SIGKILL.

`tests/speech/fakeSpeaker.js` is a complete program that speaks it.

## The words

| Where the times are from | `transcriptProvider` | When |
| ------------------------ | -------------------- | ---- |
| The engine | the engine's id: `kokoro`, `command` | It gives one time for every typed word |
| The transcriber, on the typed text | `<transcriber>+text`, e.g. `faster-whisper+text` | The engine has no clock and a [transcriber](./INTELLIGENCE.md#transcription) is set up |
| The length of the words | `spread` | Neither: the result's `note` says so |
| A reading speed | `estimate` | A stand-in |

The transcriber's *words* are never used — it writes "nineteen ninety
eight" where 1998 was typed — only its clock: the words both sides agree
on are anchors, and the typed words between two anchors share the time
that was heard between them, by their letters. A recogniser that heard
another text altogether (under 30 % of the words) is not believed.
Spread by length, a word is on average 0.19 s from where the built-in
engine says it is, and up to 0.64 s: good enough to read along, not to
cut on.

## Server

| Method | Route | Purpose |
| ------ | ----- | ------- |
| GET | `/speech/status` | `{ available, engine, reason, detail, model, license, timings, voice, provider, engines }` — the engine a clip without one gets and its default `voice`, or what is missing and how to get it; `engines`: every engine with `id`, `name`, `setting`, `available`, `reason`, `detail`, `voices` (how many), `timings`. `?fresh` asks each again. The built-in engine is really started once (two to three seconds) and then remembered |
| GET | `/speech/voices` | `{ available, engine, voices: [{ id, name, language, gender?, grade? }], default, reason }` of the engine in use, or of `?engine=`. Without an engine that is ready: no voices, and the `reason`. A ready engine may list none: the voice is then typed |
| POST | `/speech/sample` | `{ voice?, engine?, speed? }` → **the sound itself** (`audio/wav`): a line in that voice's language, made once and kept in `<data>/speech/samples/` until the engine or its model changes. Headers `X-Speech-Engine`, `X-Speech-Cached` |

Speech is generated through `POST /generate` like every generated clip —
`{ projectId, generate: { kind: "speech", text, voice, speed, engine },
clipId? }` → `202 { jobId, key, preset, backend }`, where `preset` and
`backend` are the engine's id — and stands in through
`POST /generate/standin`. The job reports the engine's progress
("Loading the voice model", "Spoke 2 of 3 passages", "Timing the words").
Refused before a job exists: `422` for an empty text, a voice the engine
does not have (`fields["generate.voice"]`) or an engine that does not
exist; `503` with the reason when nothing can speak. The sample refuses
the same way, in JSON.

## Export and the command line

`nearedit generate <edl.json>` speaks what the narration of a document
lacks, into `.nearedit/generate/` beside it; without an engine it makes
the silent stand-ins and says why (`--standins` makes only those).
Loading the document then gives every speech clip the length of what was
said — the narration after it on its track moves along — and `validate`
says so: *narration is as long as what was said: it plays at 12.933–27.833 s
(the document says 13.433–28.2 s)*. A render speaks nothing: a clip that
is still a stand-in is rendered silent, one that is out of date as it is,
and the job, its result and `POST /render/plan` carry a warning naming it.

## Measured

On four shared cores (Intel Xeon, 2.3 GHz, no graphics card), Python
3.13, `kokoro-onnx` 0.6.1, `onnxruntime` 1.32, 28 November 2026. Six
English voices (`af_heart`, `af_bella`, `am_michael`, `am_fenrir`,
`bf_emma`, `bm_george`) each said three paragraphs of plain prose and one
full of numbers and abbreviations: 24 takes, 354 s of speech. The
listener was the real transcriber — faster-whisper, model `tiny`.

| What | Result |
| ---- | ------ |
| Plain prose, words the transcriber got wrong | **0 of 768** (0.0 %), every voice |
| The hard paragraph | 50 of 234 (21 %) differ: mostly spelling ("three" for 3, "U .S."), and what is read as written — "dollar five", "sixteen nine", "i e" |
| Start of a word, engine against transcriber (965 words) | mean 63 ms, median 51 ms, 95 % within 171 ms, worst 356 ms |
| End of a word | mean 67 ms, 95 % within 163 ms, worst 330 ms |
| Speed, model loaded | 4.6 seconds of speech a second (2.3 to 5.4, as the machine was more or less busy) |
| Loading the model | 1.0 s (0.8 to 1.2), once for each paragraph |
| A paragraph of 13 to 15 s through the job | 4 to 5 s |
| Loudness | −23.7 to −22.7 LUFS; peaks −8.9 to −2.5 dB of full scale; no clipped sample; no offset from zero |
| Pauses | the longest 0.77 s; between passages −86 dB; no step in a pause above 2 % of full scale |
| Pace | 156 (`am_michael`) to 187 (`bf_emma`) words a minute |
| The stand-in's guess of the length | right on average for prose (0.3 % short), within a tenth for any one voice (8 % short for `am_michael`, 9 % long for `bf_emma`); a third short where digits are read out |
| Disk | the model 326 MB, the voices 28 MB, the Python packages 169 MB; narration 48 kB a second |

The three paragraphs went through the whole way: inserted as three clips,
spoken through the job, attached, captions switched on, rendered. The
subtitle file of the render is the script word for word, every cue
begins with its first word, and the transcriber found all 128 words in
the rendered film. Waveforms and spectrograms were looked at: speech
with its harmonics and sibilants up to 12 kHz, silence in the pauses, no
click where passages meet. What it *sounds* like — whether a voice is
pleasant, whether a stress falls wrong — nobody has judged.

## In the editor

Narration is the third thing **Create ▸ Generate** offers
([GENERATE.md](./GENERATE.md#in-the-editor) describes what all generated
clips share: the one line of where a clip stands, takes, the queue, a
reload in the middle of a job). The interface is `src/utils/generateUi/`
with `<generate-create>`, `<generate-inspector>` and `<speech-voice>`.

**Narrate a script** (*Narrate a script…*, `speech.narrate`, `Alt+Shift+N`
in both keymaps): type or paste what should be said, choose a voice — the
voices of the engine in use, by language, with **Hear a sample** (`POST
/speech/sample`, kept by the page once heard) — and press the one button.

1. The script is split as `insertSpeech` splits it; the line under the box
   says what it becomes: *3 paragraphs → 3 clips, one after another, about
   0:24* (the stand-ins' own estimate).
2. The stand-in of every paragraph is asked for first, so each clip is
   sound — silence of the estimated length, with its words — from the
   first moment. Then `insertSpeech` puts the clips on a voice track from
   the edit cursor and captions are switched on (*Captions on*, ticked by
   default): **one undo step** for all of it.
3. With a speech engine the paragraphs are generated straight away, one
   after another; each clip says where it is in the queue. Without one the
   button says *Add narration as a stand-in* and a note gives the server's
   `reason` and `npm run install-speech`.

**When a take arrives** the clip takes its length. The paragraphs that
follow it closely on its track move with its end, so narration laid end
to end stays end to end; everything else moves or stays as the editor's
ripple setting says. The transcript panel shows the script as it was
typed, and the preview draws the captions, from the stand-in on.

**Inspector ▸ Narration**, for a selected narration clip: the line of
where it stands, *What is said*, the voice (with a sample) and the speed,
and its takes as waveforms that can be heard. Changing the text of one
paragraph marks **only that clip** out of date — *Out of date — the text
changed* — and nothing is spoken again until *Generate again*. With
several narration clips selected, the voice and the speed go to all of
them and *Generate n* speaks them all. An engine that lists no voices gets
a box to type the voice's id in; a clip that names none shows *The usual
voice* — the one `GET /speech/voices` calls `default`.

## Limits

- **No voice cloning.** The voices are the ones an engine ships; NearEdit
  offers no way to imitate a particular person.
- A voice reads what is written: no direction of tone beyond speed and
  punctuation, and symbols are read literally (see above).
- English first. The other languages of the built-in engine are offered
  and were barely tried; Japanese and Mandarin are not offered.
- A changed speed, voice or text is another take; nothing is stretched.
- One generation at a time, narration included; each paragraph starts the
  model anew (a second).
- The level of the other engines is left as they give it.
- Generated speech is marked as generated in the credits.
