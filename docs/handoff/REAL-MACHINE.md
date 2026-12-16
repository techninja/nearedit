# To Finish on a Real Machine

NearEdit was built in a container with four processor cores, no graphics
card, no loudspeakers, no microphone or camera, one browser, and a
network that reaches only some services. Everything that could run there
ran for real. This page lists what could not — each with what to do and
what to look or listen for. Tick them off; none is long.

## 1. Listen

No session that worked on NearEdit could hear. All sound was checked by
measurement. A person should now listen to:

| What | Where | Listen for |
| ---- | ----- | ---------- |
| The audio logo | `examples/logo-sting/logo-sting.wav` is the sound alone; [the examples' README](../../examples/README.md) says how to render it with its picture | Does it sound like a logo — and does it land with the picture? Three candidates exist in `examples/logo-sting/sound.js` (`CHOSEN`) |
| The twelve sound effects | Create ▸ Music ▸ Sound effects — each tile has a play button | Harsh, thin or clicking ones; levels against one another |
| The example piece | `examples/made-from-nothing/` | Music against effects; one stretch near the end has no sound at all |
| A score under speech | Director ▸ Score on a narrated project | Does the music get out of the way of the voice, and come back? |
| Drum kits and synth sounds | The music editor (`Alt+M` on a music clip) | They were "tuned by measurement, not by ear" — the README says so until someone has |
| Narration from text | Create ▸ Generate ▸ Narration, once `npm run install-speech` has run | Each voice on the same paragraph; pace, clicks between sentences, loudness against music |

Write down what is wrong where it is wrong: the synth's presets are
plain data (`src/utils/music/`), an effect is a few lines
(`src/utils/music/sfx/`).

## 2. A graphics card: generated pictures and clips

Verified on Hydra (three GTX 1070 Ti, 24 GB VRAM total, running
ComfyUI). The following all ran for real and produced correct output:

- `still` preset (DreamShaper 8): still image generation, check and run.
- `ltxv-i2v` preset (LTX-Video 2B i2v): video from a start image,
  including start-image upload via the browser file picker.
- `ltxv-t2v` preset (LTX-Video 2B t2v): video from text, including
  auto-start image generation (a `still` take is generated first and
  used as the start frame).
- Proxy takes: low-resolution preview generation, result attached to
  the clip; full-res "Another take" flow.
- Cancel mid-run, second take.

The `ltxv-t2v` workflow uses `UNETLoader` + `VAELoader` + `CLIPLoader`
(model in `unet/`, not `checkpoints/`); see `workflows/ltxv-t2v/`.
The VAE is extracted from the unet file and stored separately as
`ltxv-2b-0.9.5-vae-bf16.safetensors`.

What still needs a real machine:

- A different GPU (AMD, Apple Silicon, a single high-VRAM card).
- Ollama image generation (current versions refuse it; the backend
  says so — only worth a look if that changes).
- A ComfyUI workflow imported with `nearedit generate import` from
  scratch (the shipped presets were written by hand).

## 3. Keys: Unsplash and Pexels

Found pictures were run live against NASA and Openverse. Unsplash and
Pexels need a key each and were written to their published
documentation; Wikimedia limited the shared address the build ran from.
[STOCK-SETUP.md](../app-spec/STOCK-SETUP.md) has the steps and a
checklist per provider — search, pick, see the credit, export, read the
credits file — and what each service's rules require to be on screen.
Also still unseen: any provider's real "slow down" answer.

## 4. The installers

Each fetches a model or a browser only when asked. Run each once on a
clean machine and use the feature after:

```bash
npm run install-browser
```

```bash
npm run install-cutout
```

```bash
npm run install-speech
```

Then: record a web clip of a public page; cut a person out of real
camera footage (hair, hands and a second person are where the small
model goes wrong — see how wrong); narrate a paragraph. Where this was
built, the cutout's and the speech installer each ran once for real; the
browser's ran once by accident, with no log kept. On Windows and macOS
none of the three has been run at all.

## 5. A language model: the director's AI actions

"Generate edit", "Generate script" and the plans of the brand pass,
motion piece and site demo talk to an LLM. They were tested against
local fakes that speak Ollama's and the OpenAI wire format, never
against a model. With Ollama and the model the README suggests: run
each on a real project and read what it proposes. The deterministic
half — timing on words, scenes and beats — does not depend on the model.
The same goes for whisper.cpp (faster-whisper ran for real) and for
vision tagging.

## 6. Other browsers

Chromium only, so far. Open the editor in Firefox and Safari (and on a
phone): timeline drawing and dragging, the preview with several video
tracks, sound in step, the music editor's audition (Web Audio), fonts in
titles, the export dialog's download. Parity tests compare Chromium's
canvas with the server's; another browser's text rendering may differ
by a pixel — worth knowing, not necessarily worth fixing.

## 7. Docker

The image holds the server and FFmpeg. It has no Python, so the person
cutout and the built-in speech engine cannot run inside it; the web
recorder's browser is not in it either. Decide: a second, larger image,
or documented "run these on the host".

## 8. Real footage

The test project is made of test patterns. On a real shoot, watch:
import of a folder with hundreds of files; phone footage (rotation,
variable frame rate, HDR — see [the 4K and HDR findings](./hdr/FINDINGS.md),
whose test run had no real phone HDR footage at all: look at a few clips
before the tone-mapping default of [brief 4](./briefs/04-hdr-and-4k.md) is fixed);
an hour-long timeline; a render left overnight.
