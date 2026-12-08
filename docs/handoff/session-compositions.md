# Session: Compositions — Step 1 (Data + API)

## Context

NearEdit is a browser-based Vegas-style video editor. Source is at
`/home/techninja/web/nearedit`, Node 24, no build step, plain ES modules.
The pinned README.md has the full feature overview.

We are implementing **Compositions** — reusable mini-timelines that live
inside a project and embed into adaptations as clips. The full spec is at
`docs/app-spec/COMPOSITIONS.md`. Read it before starting.

## What was working at end of last session

- `npm run watch` — clearstack TUI dashboard + dev server (`SPEC_SERVER_CMD=npm run dev` in `.env`)
- `npm run install-python` — local venv at `~/nearedit-env`, all three Python workers green
- `npm run install-python -- --ssh hydra` — faster-whisper on hydra for SSH transcription
- `.env.local` has hydra wired for ollama (LLM + vision) and SSH transcription
- Audio playback fixed: `audioCues` in `src/utils/playback/schedule.js` now picks up audio files on video tracks
- Chromium flags at `~/.config/chromium-flags.conf`: PipeWire audio + WebGPU on GTX 950

## What to build this session

**Step 1: Data + API** (no UI, no EDL changes yet)

### 1a. `project.json` — add `compositions: []`

- `src/api/projects/model.js` (or wherever the project shape is defined) —
  add `compositions` array with default `[]`
- Each entry: `{ id, name, path, resolution, fps, createdAt, updatedAt }`
- `path` is absolute, must lie inside the project folder or a
  `mediaFolder`; default: `.nearedit/compositions/<slug>.json`

### 1b. API routes

New file: `src/api/projects/compositions.js`
Wired into the Express router alongside the existing adaptation routes.

| Method | Route | Behaviour |
| ------ | ----- | --------- |
| GET | `/projects/:id/compositions` | `{ data: Composition[] }` |
| POST | `/projects/:id/compositions` | `{ name, resolution?, fps? }` → `201`. Creates the EDL file on disk. |
| PUT | `/projects/:id/compositions/:cid` | Update `name`, `resolution`, `fps` |
| DELETE | `/projects/:id/compositions/:cid` | Remove entry; delete file if it exists |
| GET | `/projects/:id/compositions/:cid/edl` | Normalised v3 EDL |
| PUT | `/projects/:id/compositions/:cid/edl` | Replace EDL → `{ ok, compositionId, updatedAt }` |

### 1c. Tests

Follow the pattern of existing server/API tests in `tests/server/`.

## Key files to read first

- `src/api/projects/` — all of it (adaptations, edl, model, routes)
- `src/api/lib/config.js` — project path validation helpers
- `src/utils/edl/factory.js` — `createEdl`, `createTrack` for the blank EDL
- `docs/app-spec/API.md` — existing route conventions
- `tests/server/` — test patterns

## Constraints

- Files max 150 lines (`SPEC_CODE_MAX_LINES=150` in `.env`)
- No build step — plain ES modules throughout
- `validateEdl` / `normalizeEdl` from `src/utils/edl/index.js` for EDL I/O
- Path security: compositions must pass the same access checks as media files
