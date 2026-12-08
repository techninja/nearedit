# How This Was Built — the Method, for Whoever Continues

Most of NearEdit after its first phase was built by one orchestrating
session and many worker agents editing **the same working tree at the same
time**, each in files of its own. This page is the method as it ended up,
including the rules that exist because something went wrong once. It works
equally for a person leading a few assistant sessions, or for one session
working alone and in order.

## The loop

1. **Contract first.** Before any code, the orchestrator writes the
   feature's document in `docs/app-spec/` — what a person does, what is in
   the document (the EDL), the operations by name, the routes, what is out
   of scope. Agents build to it and report every place reality differed;
   the document is then corrected to what exists. A feature is not done
   while its document describes something else.
2. **Cut the work so files do not overlap.** The usual cut is three or
   four agents per feature: the pure model and EDL operations
   (`src/utils/<feature>/**`, `src/utils/edl/**`), the server side
   (`src/api/<feature>/**`, a worker, the command line), the drawing
   (`src/utils/compose/**`, playback, render) when the picture changes,
   and the interface (`src/utils/<feature>Ui/**`, new components). The
   interface agent starts when the layer below has reported, and builds
   against that report.
3. **A brief per agent** (the queue's briefs in [`briefs/`](./briefs/) are
   in this shape): why, in the owner's words; where things stand; what to
   build, numbered; what is *not* theirs; the ownership list; acceptance —
   "what you must have seen yourself"; the report wanted.
4. **Verify it yourself.** An agent's report is a claim. Before a commit
   the orchestrator runs the suites the change could affect, the lint,
   type and size checks on the changed files, and **looks at the
   pictures** — screenshots of the editor, rendered frames, contact
   sheets. Several real faults were caught only this way (a caption
   drawn over a lower third; a selection box sized from the wrong frame).
5. **Commit per area, with what was checked in the message.** Work in
   progress is committed as a labelled checkpoint (`WIP checkpoint: …
   (unverified)`); a verified area gets a commit that says what was run.
6. **Then the whole tree**: `npm run spec` (answer "all", or
   `node scripts/spec.js all`) and `npm test`, and an end-to-end journey
   through the real editor in a browser.

## Rules every agent was given

- **Ownership.** Create, edit and delete only files on your list. Anything
  else: describe the change in your report. For the few files several
  features must touch (below), add lines of your own only; never reformat
  or reorder; re-read immediately before each edit.
- **No state-changing git**, no `npm install`, no new dependency, no edit
  to `package.json` — the orchestrator does those.
- **Never the whole-tree commands** (`npm run spec`, `npm test`) while
  others are working: they fix and format across the tree. Check your own
  files: `npx prettier --config .configs/.prettierrc --write <paths>`,
  `npx eslint --config .configs/eslint.config.js --max-warnings 0 <paths>`,
  `npx stylelint --config .configs/.stylelintrc.json <css>`,
  `npx tsc --project .configs/jsconfig.json | grep <your prefixes>` (must
  print nothing), `wc -l`, `npx markdownlint-cli2 --config
  .configs/.markdownlint.jsonc <md>`, `node --test <tests>`, and for
  components `npx web-test-runner --config
  .configs/web-test-runner.config.js --files "<glob>"`.
- **Never run prettier on markdown.** Markdown is checked by markdownlint
  only.
- **Sizes**: code ≤ 150 lines after prettier, tests ≤ 300, docs ≤ 500.
  Near the limit, split by responsibility; do not squeeze.
- **No `../` imports in anything the browser loads** (`src/utils`,
  `src/store`, `src/components`, `src/pages`): use `#utils/…` and the
  other aliases.
- **A server of your own**: an assigned port and a private data folder —
  `PORT=<port> NEAREDIT_DATA_DIR=<scratch>/data BROWSE_ROOTS=<scratch>
  node src/server.js`. Kill only what you started (find it by its `PORT`
  in `/proc/<pid>/environ`), never by a name pattern. Do not use ports
  6665–6669, 6679 or 6697: Chromium refuses them.
- **Scratch outside the repository.** No temp file, test clip or download
  in the tree. Test footage that is not ours to publish is never
  committed, whatever its licence.
- **Leave nothing running and nothing half-written**: no process or temp
  file may outlive a job, a failed job or a test.
- **Real code only.** No stubs, no TODOs, no made-up data dressed as
  behaviour. What cannot run here is tested through an injected stand-in
  — and the report says so in plain words.
- **Look at what you made.** Render real frames and open them. Parity
  tests skip silently without a browser: always set `CHROMIUM_PATH` and
  check that the run says "skipped 0".
- **The report**: files created, changed, deleted; the exact commands and
  their real results; every difference from the contract; what is needed
  from another area; known gaps — failures as plainly as successes.

## Files several features touch

`src/server.js`, `src/api/lib/config.js`, `bin/nearedit.js`,
`bin/lib/help.js`, `src/utils/commands/registry.js` and the keymap files,
`src/utils/inspector/inspectorParts.js`, the clip inspector, the export
dialog, the Create panel's section list, the style aggregators in
`src/styles/`, the editor page's part list, and the pointer documents
`docs/app-spec/API.md`, `CONFIGURATION.md`, `EDL.md` (pointer lines only:
both `API.md` and `EDL.md` live near the 500-line limit, and a feature's
reference belongs in its own document).

Two small registries exist so features do not edit each other's files:
timeline badges (`src/utils/timeline/badges.js` — `registerClipBadge`) and
the inspector's parts. Prefer adding a registry to adding a shared file.

## Patterns worth reusing

- **A derived file made by a job** — web recordings, rendered music, the
  person cutout, generated clips, speech: the clip holds a *description*;
  a key is computed from it; the file is cached under
  `<project>/.nearedit/<kind>/<key>`; when the job finishes the file is
  attached with `commit(next, { record: false })` so it is not an undo
  step; the clip is "out of date" exactly when the key of its description
  differs from the key of what it plays. The cutout's interface
  (`src/utils/cutoutUi/`) is the model for following such a job.
- **An engine NearEdit runs itself** — a Python worker with
  `onnxruntime`, its model fetched only by an explicit `npm run
  install-…`, and a status route that says what is missing and how to
  get it (`workers/person_matte.py`, `src/api/cutout/provider*.js`).
- **Several providers behind one interface**, chosen by a setting, the
  first ready one by default (transcription, vision, stock, generation).
- **One picture**: whatever is seen is drawn by the shared compositor
  (`src/utils/compose/`), in the browser for the preview and in Node for
  the render, and the parity tests hold the two to the same pixels. A
  feature that draws must be drawn there.

## Things that bit

- **Chained shell commands hide failures.** `test; commit` commits after a
  failed test. Read the test output, then commit.
- **A default changed in one place** broke bounds in a suite that was not
  re-run. After touching a shared default, run every suite that reads it.
- **A count in a test** ("nine elements") breaks whenever any agent adds
  one; the fix is outside the adding agent's files. Expect it; grep for
  the count.
- **hybrids**: `store.set()` is asynchronous; a model silently drops
  undeclared properties; never default a property to `undefined`; an
  attribute starting with `on` becomes a listener; and a custom tag whose
  name starts like a table tag (`caption-`, `theme-`, `track-`,
  `transcript-`, `transport-`) can flip a template into table parsing —
  keep such tags in a template of their own.
- **Nobody could hear.** No session that built this could listen. Sound
  was checked by measurement — spectra, levels, onsets, transcribing
  generated speech and comparing words — and files were handed to the
  owner to hear. Say so wherever it applies.
- **Live services**: a request to an outside service carries nothing that
  identifies the project's owner or this repository — neutral search
  words, a generic client name. Keys are the user's own and stay in their
  environment.
- **Permission refusals are final.** When the environment refused an
  agent's command (a download, an installer), the agent did not work
  around it and the orchestrator did not run it instead; that part was
  built against a stand-in and reported as such.
