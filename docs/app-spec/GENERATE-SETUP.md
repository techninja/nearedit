# Generated Clips — Finishing and Checking on a Real Machine

[GENERATE.md](./GENERATE.md) describes generated clips. This page is for a
person — or an assistant session — at a machine that **has** a generator:
a graphics card with ComfyUI, an Ollama that generates images, or a
program of one's own. It says how to connect each, how to turn a workflow
into a preset, and what to run and look at to know that it works.

**Where this stands.** NearEdit's generation was built on a machine with no
graphics card and no generator within reach. Everything up to the
generator's door runs for real and is tested. The ComfyUI and Ollama
generators were written to their published interfaces — read on
28 November 2026 — and proved against stand-in servers written for the
tests. **No real ComfyUI and no real Ollama has run any of it.** The list
at [the end](#what-this-build-could-not-check) says exactly what that
leaves open.

## Trying the flow without a graphics card

`tests/generate/comfyStub.js` is the stand-in ComfyUI the tests use. It
speaks the routes NearEdit's client uses and generates nothing: its
"pictures" are flat colours, its "clips" test bars.

```text
node tests/generate/comfyStub.js --port 8188 --step-ms 150
COMFYUI_URL=http://127.0.0.1:8188 npm start
```

Everything below then runs — progress, takes, cancel, the check — with
nothing worth looking at in the pictures.

## Connecting ComfyUI

1. Start ComfyUI. On another machine than NearEdit's, start it with
   `--listen` so it answers on the network. For a NearEdit in Docker, a
   ComfyUI on the host counts as another machine: its address is
   `http://host.docker.internal:8188` (on Linux, run the container with
   `--add-host=host.docker.internal:host-gateway`).
2. Tell NearEdit where it is, in the server's environment (with
   `npm start`, a `.env` file beside `package.json` is read):
   `COMFYUI_URL=http://127.0.0.1:8188`
3. `GET /api/generate/status` lists `comfyui` as available, with its
   version and graphics card, and each preset with what is wrong with it,
   if anything.
4. Run the conformance check — it generates nothing yet. It prints a line
   a step, like this (an illustration: versions and counts will be yours):

```text
$ nearedit generate check still
ok    The preset “still” and its workflow can be read — revision 0ff5…
ok    ComfyUI answers — ComfyUI 0.x — NVIDIA GeForce RTX …, 24 GB
ok    ComfyUI lists its nodes — 1200 node types
ok    Every node of the workflow is installed — 7 nodes
FAIL  Every model, sampler and option the workflow names is there — “Checkpoint” (node 4, ckpt_name): "sd_xl_base_1.0.safetensors"
```

The check stops being useful at the first `FAIL`: fix that and run it
again. `--url http://host:8188` checks a ComfyUI without setting anything.

## A first still

The shipped preset `still` is the classic text-to-picture graph. Its
`workflows/still/workflow.json` was written from ComfyUI's own API example
and **has not been run**.

1. It loads the checkpoint `sd_xl_base_1.0.safetensors` from ComfyUI's
   `models/checkpoints`. With another checkpoint, either set the clip's
   **Checkpoint** setting, or copy `workflows/still/` to
   `<data>/workflows/still/` and change the knob's `default` — a preset in
   the data folder wins. For a Stable Diffusion 1.5 checkpoint also change
   `limits.sizes` to sizes it makes well (`[[768, 512], [512, 768], [512, 512]]`),
   and `model` and `license` to what the credit should say.
2. `nearedit generate check still --run` makes one smallest picture — the
   smallest size, one step — and throws it away. Note the time it reports.
3. A real one, from a shell. Save as `first.json`:

```json
{ "fps": 30, "resolution": "1920x1080", "tracks": [ { "type": "video", "clips": [
  { "timelineStart": 0, "timelineEnd": 5,
    "generate": { "prompt": "a foggy pine forest at dawn, wide shot", "seed": 12345 } } ] } ] }
```

```text
nearedit generate first.json     # prints …/.nearedit/generate/<key>.png
nearedit frame first.json --time 2
nearedit render first.json
```

Look at the picture: is it the prompt, is it 1344 × 768, does the frame
show it filling 1920 × 1080 with the slow move. Change `seed` and run
`generate` again: another picture, and both files are kept. Run it a
third time unchanged: *every generated clip has its take: nothing to do*.

## Turning a workflow into a preset

Any workflow that runs in your ComfyUI can become a preset.

1. In ComfyUI, open the workflow and make sure it runs. Then **Workflow →
   Export (API)**. That file names every node input; the ordinary *Save*
   file does not, and is refused.
2. `nearedit generate import wan_t2v_api.json --id wan-t2v --name "Wan 2.1"`
   writes `<data>/workflows/wan-t2v/preset.json` and the workflow beside
   it, and says what it recognised and what it did not find.
3. **Review `preset.json`** — the import recognises, it does not know:
   - `inputs`: is `prompt` the positive text and `negative` the negative
     one; is `seed` every place noise is seeded; are `width`, `height` and
     (video) `frames`, `fps` the nodes that decide them.
   - `output`: the node that saves the result.
   - `limits.sizes`: the sizes the model makes well — the import offers
     the workflow's own, the same on its side, and a square. For video,
     `fps` is the model's rate, `frames.step` / `offset` the counts it
     accepts, `frames.max` and `maxSeconds` the longest clip **your card**
     manages: the import sets them to what the workflow had.
   - `knobs`: add what you want to turn in the inspector, remove the rest.
   - `model` and `license`: what the credit of every clip will say. Read
     the model's card.
4. `nearedit generate check wan-t2v`, then `--run`.

### Worked example: text to video

ComfyUI's own template *Wan 2.1 Text to Video* (`text_to_video_wan.json`
in Comfy-Org/workflow_templates). This header is what the import writes
for it, with `model`, `license` and the limits filled in by hand.
**An example, unverified: no real ComfyUI has run it.**

```json
{ "id": "wan-t2v", "name": "Wan 2.1 text to video", "kind": "video", "backend": "comfyui",
  "workflow": "workflow.json",
  "inputs": { "prompt": ["6", "text"], "negative": ["7", "text"], "seed": ["3", "seed"],
              "width": ["40", "width"], "height": ["40", "height"],
              "frames": ["40", "length"], "fps": ["49", "fps"] },
  "output": "50",
  "limits": { "sizes": [[832, 480], [480, 832], [640, 640]], "multiple": 16,
              "fps": 16, "maxSeconds": 5.1, "frames": { "step": 4, "offset": 1, "max": 81 } },
  "knobs": { "steps": { "input": ["3", "steps"], "type": "number", "default": 30,
                        "min": 1, "max": 100, "step": 1, "label": "Steps" },
             "cfg": { "input": ["3", "cfg"], "type": "number", "default": 6,
                      "min": 0, "max": 30, "step": 0.1, "label": "Guidance" } },
  "model": "Wan 2.1 T2V 1.3B", "license": "Apache 2.0",
  "requires": ["UNETLoader: wan2.1_t2v_1.3B_fp16.safetensors",
               "CLIPLoader: umt5_xxl_fp8_e4m3fn_scaled.safetensors",
               "VAELoader: wan_2.1_vae.safetensors"] }
```

Node 40 is `EmptyHunyuanLatentVideo` (size and `length`), 49 `CreateVideo`
(`fps`), 50 `SaveVideo`. The template's own length is 33 frames; 81 at
16 fps — five seconds — is what the model is usually run at. To check on
the machine: that a length of `4n + 1` frames is what the model wants,
what your card manages, and the licence on the model's card.

### Worked example: image to video

The template *Wan 2.1 Image to Video* (`image_to_video_wan.json`).
**An example, unverified.** Only what differs from the header above:

```json
{ "id": "wan-i2v", "name": "Wan 2.1 image to video", "kind": "video", "backend": "comfyui",
  "inputs": { "prompt": ["6", "text"], "negative": ["7", "text"], "seed": ["3", "seed"],
              "width": ["50", "width"], "height": ["50", "height"],
              "frames": ["50", "length"], "fps": ["55", "fps"], "start": ["52", "image"] },
  "output": "56",
  "limits": { "sizes": [[832, 480], [480, 832], [512, 512]], "multiple": 16,
              "fps": 16, "maxSeconds": 5.1, "frames": { "step": 4, "offset": 1, "max": 81 } } }
```

Node 50 is `WanImageToVideo`, 52 the `LoadImage` whose picture feeds it.
A clip's `start` picture is uploaded to ComfyUI's input folder as
`nearedit-<key>.<ext>` before the workflow is queued, and `start` is set
to that name. To check: that ComfyUI accepts the name, that the video
begins on the picture, and what happens when the picture's shape is not
the size asked for. A generated still becomes such a clip with
`updateGenerate(edl, clipId, { kind: 'video', preset: 'wan-i2v', start: <its file> })`.

Newer templates wrap their nodes in a subgraph; their exported files name
nodes with compound ids. The import treats ids as text and follows links,
so they should be recognised — none was at hand to try.

## Ollama

Ollama documented image generation as an experiment from version 0.14.3
(January 2026, macOS first; models `x/z-image-turbo`, `x/flux2-klein`)
through 0.32. From 0.33 on its server answers *image generation models are
not currently supported* and its documentation no longer mentions it —
that is how things stood on 28 November 2026. So this works only with an
Ollama of those versions, or of a later one that brings it back.

1. `ollama pull x/z-image-turbo`, and `OLLAMA_URL` when Ollama is not at
   `http://127.0.0.1:11434`. `OLLAMA_IMAGE_MODEL` names the model outright.
2. `GET /api/generate/status`: `ollama` is available and names the model,
   and a preset `ollama` is listed. With no ComfyUI connected, a picture
   that names no preset is made there.
3. Generate a still as [above](#a-first-still).

What NearEdit sends is what Ollama documented: `POST /api/generate` with
`model`, `prompt`, `width`, `height`, `steps` (only when the **Steps**
setting is not 0), `options.seed`, reading `{ completed, total }` lines
and the final `image`. **Assumed, not documented:** that a model which
generates images shows `image` among the `capabilities` of `/api/tags` or
`/api/show` (the name is in Ollama's source); that closing the connection
stops the generation. There is no field for a negative prompt: it is left
out, and the result says so.

## A program of your own

`GENERATE_COMMAND` is a command line — a program and its arguments, split
into words without a shell. The protocol is in
[GENERATE.md](./GENERATE.md#generators). A skeleton in Python:

```python
#!/usr/bin/env python3
import json, sys

request = json.load(sys.stdin)
if request.get("probe"):
    print(json.dumps({"kinds": ["image"], "model": "My model", "license": "…"}))
    sys.exit(0)

def step(done, total):  # call this from your sampler
    print(json.dumps({"progress": done / total, "message": f"step {done} of {total}"}), flush=True)

picture = make_picture(request["prompt"], request["negative"], request["seed"],
                       request["width"], request["height"], step)  # yours
picture.save(request["output"] + ".png")
```

`GENERATE_COMMAND="python3 /path/to/generate.py"`, restart, and
`/api/generate/status` shows what the program said it is; the presets are
`command` and, when it names `video`, `command-video`.
`tests/generate/fakeGenerator.js` is a complete program that speaks the
protocol (it "generates" with FFmpeg).

## Acceptance checklist

Run on the machine with the generator; note the numbers.

| # | Do | Look at, note |
| - | -- | ------------- |
| 1 | `node --test "tests/generate/*.test.js" "src/utils/generate/**/*.test.js" bin/lib/generate.test.js` | All pass there too |
| 2 | `nearedit generate check still` | Every step `ok`. ComfyUI's version, the card, its memory |
| 3 | `nearedit generate check still --run` | A picture came back. Seconds for one step |
| 4 | [A first still](#a-first-still) at `1920x1080`, `1080x1920`, `1080x1080` | Each picture is the prompt; sizes 1344 × 768, 768 × 1344, 1024 × 1024; seconds per picture |
| 5 | The same document again; then another `seed` | Nothing runs the first time; a new, different picture the second; both files there |
| 6 | Watch `GET /api/jobs/<id>` (or the editor) during a generation | The percentage moves with the sampler's steps and never goes back; the words name the node |
| 7 | Cancel a job half-way | ComfyUI's queue is empty and the card idle within seconds; nothing new in `.nearedit/generate/` |
| 8 | Name a checkpoint that is not there; stop ComfyUI during a run | A sentence naming “Checkpoint”; *ComfyUI went away during the generation* |
| 9 | Import and check a text-to-video workflow; generate a 3 s and a 10 s clip | Frames, rate and length as the header says; the 10 s clip is shortened and says so; seconds per second of video; memory at its peak |
| 10 | Import an image-to-video workflow; generate from a still | The upload is accepted; the video begins on the picture |
| 11 | Render a timeline with one generated clip and one stand-in, with `credits: "txt"` | A warning names the stand-in; the credits file has the line *“AI-generated picture” by <model> — <licence>* |
| 12 | Close ComfyUI's browser tab, then generate; generate while ComfyUI is busy with a job of its own | Still works; waits its turn and then runs |

Whatever fails: the fix belongs in `src/api/generate/backends/comfyui/`
(the client, the follower, the error sentences) or in the preset, and a
case in `tests/generate/comfyStub*.js` that makes the stand-in behave as
the real one did.

## Speech

Narration ([SPEECH.md](./SPEECH.md)) is the one kind that was run for
real where this was built: the built-in voice (Kokoro), and the
operating system's voice with `espeak-ng`. Nobody could *listen* there —
what was generated was transcribed and measured instead. Three engines
were written to their documentation and are still to be run:

**A speech server** (`openai`). Start one — Kokoro-FastAPI, Speaches,
LocalAI — or use a hosted one, then:

```ini
SPEECH_PROVIDER=openai
SPEECH_URL=http://127.0.0.1:8880        # with or without /v1
SPEECH_MODEL=kokoro                     # the model's name there; default tts-1
SPEECH_API_KEY=…                        # when the server asks for one
```

`GET /api/speech/status` must then name `openai` with the server's host;
`GET /api/speech/voices` lists what `GET /v1/audio/voices` answers there
(Kokoro-FastAPI has it; where a server has none, the list is empty and
the voice is typed). NearEdit asks for `response_format: "wav"` and
converts whatever comes back. Proved against
`tests/speech/speechStub.js` only.

**macOS** (`system`, `say`). Nothing to set. Written to the manual:
`say -v '?'` for the voices, `say [-v voice] -r <words a minute> -o
out.aiff -f text.txt` to speak.

**Windows** (`system`, `System.Speech` through `powershell`). Nothing to
set. Written to the documentation of `SpeechSynthesizer`:
`GetInstalledVoices`, `SelectVoice`, `Rate` (−10 to 10 — the speed is
mapped as 10 · log₃ of it, which is an assumption about what a step
means), `SetOutputToWaveFile`, `Speak`.

| # | Do | Look at, note |
| - | -- | ------------- |
| 1 | `node --test "tests/speech/*.test.js"` with `SPEECH_PYTHON` set and the model installed | All pass; `real.test.js` is not skipped; on a Mac or a PC the line of `system.test.js` that runs the machine's own voice |
| 2 | `GET /api/speech/status?fresh` | The engine, its `detail`; for `system` the program that was found |
| 3 | `POST /api/speech/sample` for three voices, and **listen** | Each says its line; the voices differ; nothing is cut off at the start or the end |
| 4 | In a document: `insertSpeech` of three paragraphs, `nearedit generate`, `nearedit render` with captions on | The narration is understandable and evenly loud; the captions light up with the words; paragraphs follow each other with a natural pause |
| 5 | The same with `SPEECH_PROVIDER=system`, and with a transcriber set up and without | The sidecar's `transcriptProvider` is `<transcriber>+text`, then `spread`; captions are near the words in the first case, roughly so in the second |
| 6 | On Windows: speeds 0.5, 1 and 2 | Whether the lengths are about double, same, half — the mapping of the rate |
| 7 | A text with numbers, a name, a foreign word | What is misread: it belongs in [SPEECH.md](./SPEECH.md#kokoro--the-built-in-voice), "It reads what is written" |

## What this build could not check

- **ComfyUI, all of it:** that `POST /prompt`, the WebSocket messages,
  `/history`, `/view`, `/upload/image`, `/queue` and `/interrupt` behave
  as their source and documentation read; the wording of real node
  errors; what a current ComfyUI sends for a node that fails; workflows
  exported with subgraphs; a ComfyUI behind a login or a proxy.
- **The shipped `still` workflow** on a real checkpoint; the sizes and
  sampler names in its header against a real `/object_info`.
- **Every video workflow.** The fixtures of the import were converted
  from ComfyUI's templates by hand-written rules, not exported from a
  running ComfyUI.
- **Ollama, all of it** — see [above](#ollama).
- **How long anything takes, and how much memory it needs.**
- **Speech: how any of it sounds.** No person has heard the narration:
  it was transcribed and measured. A speech server, `say` and Windows
  speech were never run ([Speech](#speech)); the built-in voice was not
  run on a graphics card (`onnxruntime-gpu`), and beyond English only
  two sentences each of French, Spanish, Italian and Portuguese.
- **What a generated picture looks like.** Nobody has seen one from this.
- Interrupting a run on a ComfyUI older than the one whose source was
  read: such a server interrupts whatever is running, so NearEdit asks
  only when the queue says the running job is its own.
