# Starter Projects and Remote Media

Two features that ship together: **starter projects** let a new user open
a working, editable example in one step from the home screen; **remote
media clips** let a timeline reference a file by URL, downloading it into
the project on first use so the clip is ordinary footage from then on.
Remote media is the foundation starter projects use to ship without
bundling large video files.

## Starter projects

### What they are

A starter project is a folder of source files, a built EDL and a
`.nearedit/project.json` that the server can register and open. The user
picks a destination folder; the installer copies the source files there,
writes the project file and registers it — the project opens in the editor
immediately.

Two starters ship:

| Id | Name | What it shows |
| -- | ---- | ------------- |
| `made-from-nothing` | Made from nothing | Generators, particles, effects, keyframes, the audio logo — no footage, no images, no sound file. The existing example, wrapped as a project |
| `brand-showcase` | Brand showcase | A narrated piece with web-sourced B-roll, auto-captions, a person cutout placeholder and the NearEdit brand kit applied — every major feature in one timeline |

### Entry point

The home screen gains a **"Start from an example"** path alongside "New
project" and "Open project". It appears:

- on the first-run welcome screen, as a second button below "Create your
  first project";
- in the project list header, as a secondary button beside "New project".

Pressing it opens a two-step dialog (`<project-from-example>`):

1. **Pick an example** — a card grid, one card per starter: name,
   thumbnail (a still from the example's EDL, rendered at build time and
   shipped as a PNG beside the starter), a one-sentence description, and
   a "What's inside" disclosure that lists the features it demonstrates.
2. **Choose a folder** — the existing folder browser, with the same
   "Choose folder…" / "Change…" flow as the new-project dialog. The
   folder must be empty or not exist; a folder that already holds a
   project is refused with a message. A name field is pre-filled from the
   starter's name and is editable.

On submit the installer runs as a job (`type: example`, lane `example`,
one at a time). Progress messages name each step: "Copying source files",
"Fetching remote media (2 of 4)", "Building timeline", "Writing project
file". When it finishes the project is registered and the editor opens on
it, as if the user had created a new project.

### Server routes

| Method | Route | Purpose |
| ------ | ----- | ------- |
| GET | `/examples` | `{ data: [ExampleMeta] }` — the list of starters |
| POST | `/examples/install` | `{ id, path, name? }` → `202 { jobId }`. Job result: `{ projectId, path }` |

`ExampleMeta`:

```json
{ "id": "brand-showcase", "name": "Brand showcase",
  "description": "A narrated piece with B-roll, captions, cutout and brand kit.",
  "features": ["captions", "stock", "cutout", "brand"],
  "thumbnail": "/examples/brand-showcase/thumbnail.png",
  "duration": 45, "adaptations": 2 }
```

`POST /examples/install` refuses: `404` for an unknown id, `403` if the
path is outside `BROWSE_ROOTS`, `409` if the folder already holds a
project file, `422` if the name is empty.

### Installer (`src/api/examples/`)

```
src/api/examples/
  index.js          ← the two routes
  list.js           ← reads STARTERS, returns ExampleMeta[]
  install.js        ← the install job
  starters/
    made-from-nothing/
      starter.js    ← install(destFolder, name, ctx) → projectId
    brand-showcase/
      starter.js
      scenes/       ← EDL builder (mirrors examples/made-from-nothing/scenes/)
      build.js      ← node examples/brand-showcase/build.js to rebuild the EDL
```

Each `starter.js` exports:

```js
/**
 * @param {string} dest - Absolute path of the destination folder
 * @param {string} name - Project name chosen by the user
 * @param {{ signal: AbortSignal, log: (msg: string) => void }} ctx
 * @returns {Promise<string>} The new project's id
 */
export async function install(dest, name, ctx) { … }
```

It calls `createProject({ path: dest, name })` (the same function the
HTTP route calls) to write and register the project file, then replaces
the root adaptation's EDL with the built one via `writeProject`.

### Made-from-nothing starter

The simplest case: no remote media, no generated files.

1. `mkdirSync(dest, { recursive: true })`
2. `createProject({ path: dest, name })`
3. Build the EDL: `buildPiece()` from `examples/made-from-nothing/piece.js`
4. Write it as the root adaptation's EDL via `writeProject`
5. Add a second adaptation: `9:16`, `1080x1920`, empty EDL — to show the
   adaptation concept in the UI without requiring a portrait build

No media files are copied: the piece uses only generators and music clips.

### Brand showcase starter

Described in full in [the section below](#brand-showcase-example).

---

## Remote media clips

### What they are

A clip whose `sourceFile` is a URL (`http://` or `https://`) rather than
an absolute path. On first use — preview, render, or analysis — the server
downloads the file into `<project>/.nearedit/remote/<sha256-of-url>.<ext>`
and the clip plays from there. Until the download is complete the clip
shows a **downloading** placeholder (the same stand-in card style as
generated clips, with a progress bar).

This is the mechanism starter projects use to ship B-roll and narration
without bundling large files in the repository.

### In the document

```json
{ "sourceFile": "https://images-assets.nasa.gov/image/PIA00342/PIA00342~orig.jpg",
  "timelineStart": 8, "timelineEnd": 13,
  "remote": { "url": "https://images-assets.nasa.gov/image/PIA00342/PIA00342~orig.jpg",
              "sha256": "a3f9…", "size": 1234567, "fetchedAt": "" } }
```

- `sourceFile` is the URL while the file has not been fetched; once it
  has, `sourceFile` is updated to the local path and `remote.fetchedAt`
  is set. The `remote` block stays so the origin is always known.
- `sha256` and `size` are set at EDL-build time (the starter knows the
  files it will fetch). They are used to verify the download and to show
  a deterministic progress bar. Both are optional: a clip without them
  downloads and verifies by content type only.
- `normalizeEdl` accepts `remote` on any clip that has a URL as
  `sourceFile`. `validateEdl` warns for a clip whose `remote.url` does
  not match its `sourceFile` (they should be the same until fetched).

### Allowed origins

Remote media is opt-in per origin. `REMOTE_MEDIA_ALLOW` (environment
variable, comma-separated) lists the hostnames whose files may be fetched:

```
REMOTE_MEDIA_ALLOW=images-assets.nasa.gov,upload.wikimedia.org
```

The default is empty: no remote media is fetched unless the variable is
set. The installer sets it for the duration of the install job by passing
the list of origins it needs to the fetch helper directly — it does not
require the user to configure the variable for a one-time install.

The same gate that web clips use (`src/api/web/gate.js`) checks every
redirect: a private address is refused in every disguise.

### Server: fetch route and job

| Method | Route | Purpose |
| ------ | ----- | ------- |
| POST | `/remote/fetch` | `{ projectId, url, sha256?, size? }` → `202 { jobId }`. Job type `remote`, lane `remote` (one per project at a time). Result: `{ file, url, sha256, size, cached }` |
| GET | `/remote/status?projectId=&url=` | `{ fetched, file?, progress?, jobId? }` — whether a URL has been fetched for this project |

The fetch job:

1. Checks the URL against `REMOTE_MEDIA_ALLOW` (or the installer's
   explicit allow list).
2. Streams the response into
   `<project>/.nearedit/remote/<sha256-of-url>.<ext>` (extension from
   `Content-Type`).
3. Verifies `sha256` and `size` when given.
4. On success: updates every clip in the project's saved EDL whose
   `sourceFile` matches the URL — sets `sourceFile` to the local path and
   `remote.fetchedAt` to now — and saves the project file.

The editor watches for `job_update` messages of type `remote` and, when
one completes, re-fetches the EDL and repaints the timeline. The
downloading clip shows a progress bar driven by the job's `progress`
field.

### Preview and render behaviour

- **Preview**: the compositor host checks whether `sourceFile` is a URL.
  If so it asks `GET /remote/status` and, if not yet fetched, starts
  `POST /remote/fetch` and shows the downloading placeholder. When the
  job completes the host swaps in the local path and repaints.
- **Render**: `prepareRender` resolves remote clips before planning. A
  clip still at a URL after resolution (fetch failed or timed out) is
  rendered as a stand-in and named in `warnings`.
- **`nearedit validate`**: warns for every clip whose `sourceFile` is
  still a URL.
- **`nearedit render`**: resolves remote clips first, with progress to
  stderr. `--no-remote` skips resolution and renders stand-ins.

### `remote` block operations

`setRemoteFetched(edl, url, localPath)` — replaces `sourceFile` with
`localPath` and sets `remote.fetchedAt` on every clip whose `sourceFile`
matches `url`. One undo step in the editor (applied without undo when the
server updates the saved EDL).

`remoteClips(edl)` — every clip whose `sourceFile` is a URL, with its
`remote` block.

---

## Brand showcase example

### Overview

A ~45 second narrated piece that demonstrates: auto-captions on a speech
clip, web-sourced B-roll images with credits, a person cutout placeholder,
and the NearEdit brand kit applied. All media is either generated at
install time (narration via FFmpeg/Kokoro) or fetched from NASA and
Wikimedia Commons (no key needed, CC0 / public domain).

### Source files

| File | Origin | How obtained |
| ---- | ------ | ------------ |
| `narration.mp4` | Generated | FFmpeg `flite` voice (or Kokoro if installed); transcript written as sidecar at install time |
| `stock/nasa-earth.jpg` | NASA Images | Remote media: `https://images-assets.nasa.gov/image/PIA00342/PIA00342~orig.jpg` |
| `stock/nasa-moon.jpg` | NASA Images | Remote media |
| `stock/nasa-stars.jpg` | NASA Images | Remote media |
| `stock/wikimedia-browser.jpg` | Wikimedia Commons | Remote media: a CC0 screenshot of a browser |
| `cutout-placeholder.mp4` | Generated | A 5-second test-pattern clip with a centred rectangle — a stand-in for "film yourself here" |

All remote files are CC0 or NASA (no copyright claim). Their `sha256` and
`size` are recorded in the starter at build time.

### Timeline structure

Three acts, two adaptations.

**Main Edit (16:9, 1920×1080, 30 fps):**

| Act | Seconds | Tracks | What it shows |
| --- | ------- | ------ | ------------- |
| Intro | 0–8 | Brand intro element, logo sting (from `logo-sting/opening.js` offset to t=0), audio logo | Brand kit: `apply brand` intro |
| Narration | 8–38 | Narration clip (speech, captions on), 4 NASA/Wikimedia stills as B-roll with ken-burns, lower third at first word | Auto-captions, found pictures with credits, brand lower third |
| Outro | 38–45 | Cutout placeholder clip (person cutout stand-in), brand outro element, credits card | Person cutout workflow, credits card, brand outro |

**Short (9:16, 1080×1920):** empty EDL — demonstrates the adaptation
concept; the user builds it themselves.

### Narration script

```
NearEdit lets you edit video right in your browser, next to your footage.
Drop in a folder, analyse it, and the assistant editor builds a rough cut.
Then trim, slip and cross-fade on the timeline — and export when it is ready.
Everything runs on your own machine. Your media never leaves.
```

Four sentences, ~28 seconds at a natural pace. The transcript is written
as a sidecar beside `narration.mp4` at install time so captions work on
first open without a transcription job.

### B-roll placement

One still per sentence, placed to cover the narration with a 0.5 s
overlap at each end (so cross-fades work). Ken-burns moves alternate:
zoom-in, pan-left, zoom-out, pan-right. Each clip carries its credit
block from the NASA/Wikimedia source.

### Captions

`captions.on: true` on the narration clip. Style: `pop` preset (the
brand kit's caption style). The words come from the sidecar written at
install time — no transcription job needed on first open.

### Person cutout placeholder

A `placeholder: true` clip at `t=38..43` on the front video track, with:

```json
{ "placeholder": true, "intent": "cutout",
  "label": "Your cutout here",
  "prompt": "Replace this with a clip of yourself filmed against any background. Select it and choose Inspector ▸ Cutout to remove the background." }
```

The `cutout-placeholder.mp4` (a test-pattern clip) sits on the track
below it as a visual stand-in so the timeline is not empty there.

### Brand kit

The NearEdit brand kit (`examples/kits/nearedit/`) is set as the
project's kit at install time (`project.kit = 'nearedit'`). The EDL
builder calls `applyBrand` (the same function as Director ▸ Apply brand)
so the intro, outro, lower third and caption style are already in the
timeline when the project opens.

The kit folder is copied into `<dest>/.nearedit/kits/nearedit/` so the
project is self-contained and the kit is available without the user
configuring `NEAREDIT_KITS_DIR`.

### Credits card

`insertCredits(edl, kit)` is called after the B-roll clips are placed, so
the credits card at the end of the outro lists the three NASA images and
the Wikimedia image automatically.

### Install sequence

```
1. mkdirSync(dest)
2. createProject({ path: dest, name })
3. Generate narration.mp4 + sidecar (FFmpeg; placeholder hum if no voice)
4. Generate cutout-placeholder.mp4 (FFmpeg test pattern, 5 s)
5. Copy examples/kits/nearedit/ → dest/.nearedit/kits/nearedit/
6. Fetch remote media (4 files) via the fetch helper with explicit allow list
7. Build EDL: buildShowcase(dest, { narrationFile, stockFiles })
8. Apply brand: applyBrand(edl, kit, { … })
9. Insert credits card: insertCredits(edl, kit)
10. Write EDL as root adaptation; add empty 9:16 adaptation
11. writeProject(projectId, project)
```

Steps 3–6 run in parallel where possible. Step 6 is skipped for files
already present (the installer is idempotent: running it twice into the
same folder is safe because `createProject` re-registers rather than
overwrites).

---

## Files to create or modify

### New files

| Path | What |
| ---- | ---- |
| `docs/app-spec/STARTERS.md` | This document (the spec) |
| `src/api/examples/index.js` | Routes: `GET /examples`, `POST /examples/install` |
| `src/api/examples/list.js` | `ExampleMeta[]` from the starters directory |
| `src/api/examples/install.js` | Install job: calls `starter.install()`, registers project |
| `src/api/examples/starters/made-from-nothing/starter.js` | Wraps existing `buildPiece()` |
| `src/api/examples/starters/brand-showcase/starter.js` | Full install sequence |
| `src/api/examples/starters/brand-showcase/build.js` | Rebuilds the EDL (like `made-from-nothing/build.js`) |
| `src/api/examples/starters/brand-showcase/scenes/narration.js` | Narration act |
| `src/api/examples/starters/brand-showcase/scenes/intro.js` | Brand intro act |
| `src/api/examples/starters/brand-showcase/scenes/outro.js` | Cutout + brand outro act |
| `src/api/remote/index.js` | Routes: `POST /remote/fetch`, `GET /remote/status` |
| `src/api/remote/fetch.js` | Fetch job: download, verify, update EDL |
| `src/api/remote/gate.js` | Allow-list check (wraps `src/api/web/gate.js`) |
| `src/utils/edl/remoteClips.js` | `remoteClips()`, `setRemoteFetched()` |
| `src/components/organisms/project-from-example/project-from-example.js` | Two-step dialog |
| `src/components/organisms/project-from-example/project-from-example.css` | |
| `src/utils/projects/fromExample.js` | State and actions for the dialog |

### Modified files

| Path | Change |
| ---- | ------ |
| `src/api/server.js` | Mount `/examples` and `/remote` routers |
| `src/utils/edl/types.js` | Add `remote` block to clip typedef |
| `src/utils/edl/normalize.js` | Accept and normalise `remote` on clips |
| `src/utils/edl/validate.js` | Warn for URL `sourceFile` without `remote`, mismatched URL |
| `src/utils/edl/index.js` | Export `remoteClips`, `setRemoteFetched` |
| `src/api/render/prepare.js` | Resolve remote clips before planning |
| `src/utils/playback/host.js` | Detect URL `sourceFile`, trigger fetch, show placeholder |
| `src/components/organisms/project-list/project-list.js` | Add "Start from an example" button |
| `src/pages/home/home-view.js` | Import `<project-from-example>` |
| `docs/app-spec/API.md` | Document `/examples` and `/remote` routes |
| `docs/handoff/README.md` | Add starters to "What is built" table |
| `examples/README.md` | Add brand-showcase section |

---

## What was checked and what was not

The remote media fetch path, the allow-list gate and the EDL update are
new code. The brand kit application, credits card, captions and the
narration generator all run for real in the existing codebase. The
brand-showcase EDL builder follows the same pattern as
`examples/made-from-nothing/piece.js` and can be validated with
`nearedit validate` before the UI is built.

The NASA and Wikimedia URLs used in the starter were verified live during
the buildout session that proved captions, stock images and the brand kit.
Their `sha256` and `size` values must be recorded at the time the starter
is written and checked again before shipping.

The person cutout placeholder is a stand-in by design: the feature itself
runs for real (the matting model, the cutout file, the compositor path)
but a starter project cannot ship a clip of a real person. The placeholder
and its prompt are the honest way to show the feature.

## Open questions for the next session

1. **Thumbnail generation.** The `thumbnail.png` for each starter's card
   is a rendered frame. It can be generated by `nearedit frame` at build
   time and committed, or generated on first request by the server. The
   committed approach is simpler and avoids a server-side render on first
   load; the frame command already exists.

2. **Remote media in the editor's media bin.** A fetched remote file
   appears in the project folder under `.nearedit/remote/`. The bin
   currently hides `.nearedit/` contents. Decide: show fetched remote
   files in the bin (with their `source` from the `remote` block), or
   keep them hidden (they are already on the timeline).

3. **`REMOTE_MEDIA_ALLOW` default.** The current proposal is empty by
   default (no remote fetching without configuration). An alternative is
   to allow NASA and Wikimedia Commons by default, since both are used by
   the built-in starters and have no key requirement. This would let the
   starters work out of the box without any environment configuration.

4. **Idempotent install.** The install job is designed to be safe to run
   twice. Decide whether to expose a "Reinstall" option in the UI for a
   project that was installed from a starter, or leave it as a
   command-line-only escape hatch.

5. **9:16 brand-showcase adaptation.** The empty 9:16 adaptation is a
   placeholder. A future session could build a real portrait EDL using the
   same narration and stock files, demonstrating the adaptation workflow
   end to end.
