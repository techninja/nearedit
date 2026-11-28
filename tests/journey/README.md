# The Journey — the Real Editor, End to End

One pass through NearEdit as a person uses it: a real browser on a real
server, a project made for the occasion, a check after every step. The
unit and component tests say each part works; the journey says the parts
work **together** — a title typed in the inspector shows in the preview,
the exported file holds the frame the compositor draws, a recording made
by the web recorder lands on the timeline.

It is not part of `npm test`: it takes a few minutes and needs FFmpeg
and a Chromium.

```text
node tests/journey/run.js                      everything
node tests/journey/run.js made animate         only these chapters, in this order
node tests/journey/run.js --keep /tmp/journey  keep screenshots, downloads, the server's log
```

Set `CHROMIUM_PATH` when Playwright has no browser of its own; set
`WEB_CAPTURE_NO_SANDBOX=1` where the web recorder's browser cannot use
its sandbox (containers, some CI). The exit code is 0 when every check
passed.

## What it sets up, and takes down

[`stage.js`](./stage.js) makes, in one temporary folder: the test project
(`npm run test-project` — a narrated clip with its transcript, b-roll, a
music bed, stills), the web recorder's test site (`tests/web/site/`), a
stand-in generator (`tests/generate/comfyStub.js`), and a NearEdit
server on a free port with data of its own and **no language, vision or
speech model** — what the journey checks must not depend on one. Nothing
touches your projects or your data folder.

## Chapters

Each file in [`chapters/`](./chapters/) exports a `title` and a default
function taking the journey `j` ([`kit.js`](./kit.js)): the page,
`check(name, ok, detail)`, the app's own modules reached from inside the
page (`j.app((m) => m.session.getDoc())`), and helpers such as `j.clips()`,
`j.seek(t)`, `j.preview()` (how much of the preview is lit, and a hash of
it), `j.startOver()` and `j.shot(name)`.

| Chapter | What a person does in it |
| ------- | ------------------------ |
| `made` | Starts from an empty timeline: a gradient, snow, a title typed in the inspector, a glow, a look |
| `animate` | Keyframes with the diamond, stepping between keys, dragging the layer on the preview, undo to nothing and back (needs `made`) |
| `exported` | Autosave, reload, play, export — and a frame of the file compared with the compositor's (needs `made`) |
| `pieces` | Opens the example that ships in `examples/`, plays it; has the director build a piece from three lines |
| `webClip` | Aims at things on a page, records the real page, zooms on the click (skips itself without a recorder browser) |
| `music` | A beat from the Create tab, changed in the music editor, heard on the beat in the exported file |
| `brand` | A lower third from the kit, captions from the transcript, the person cutout explaining what it lacks |
| `themes` | Follows the system's light or dark, chooses a theme, reloads, goes back |
| `owed` | A sound effect, a credit written by hand in the inspector, the credits file of an export |
| `generated` | Describes a picture and has the stand-in generator make it, takes a second take, changes the words; pastes a script and gets narration clips that stand in, with their words |

To add one: write `chapters/<name>.js` like its neighbours, add the name
to `CHAPTERS` in [`run.js`](./run.js), keep it under 150 lines, and make
it start from `j.startOver()` unless it means to build on the chapter
before.

## What it does not cover

Anything that needs a model or a service — transcription, the director's
language-model actions, the real person matte, found pictures from live
providers, a real generator (the stage's stand-in makes flat colours), a
voice that really speaks — and anything about how sound *sounds*.
Sound is checked by measurement only (loud on the beat, silent between).
Chromium is the only browser it drives.
