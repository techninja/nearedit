/**
 * Help text of `nearedit generate`, kept beside the command.
 * @module bin/lib/generateHelp
 */

export const GENERATE_OVERVIEW = `  nearedit generate <edl.json> [--standins] [--media dir]
  nearedit generate import <workflow_api.json> [--id name] [--name "…"] [--to dir]
  nearedit generate check [preset] [--run]`;

export const GENERATE_USAGE = {
  generate: `nearedit generate <edl.json> [--standins] [--media dir]

  Make what the generated clips of a document still lack — clips that carry
  "generate": { "prompt": "…" } — on the generator you run yourself (ComfyUI,
  Ollama, or a program of your own), into .nearedit/generate/ beside the
  document. "frame", "render" and "validate" find the files there. A clip that
  cannot be generated gets its stand-in card — the prompt as a picture — so the
  document can be rendered all the same. Prints the path of each file made.
  Exits 0 when every clip has its take, 1 when some are still stand-ins.

  Narration — "generate": { "kind": "speech", "text": "…", "voice": "af_heart" }
  on an audio track — is spoken by the speech engine (npm run install-speech
  for the built-in one; see docs/app-spec/SPEECH.md). Its clip takes the length
  of what was said, and narration that follows it on its track moves along; its
  stand-in is silence as long as the text would take.

  --standins            Make only the stand-in cards: nothing is generated
  --media <dir>         Also allow media from this folder (may be repeated)

nearedit generate import <workflow_api.json> [--id name] [--name "…"] [--to dir] [--force]

  Turn a workflow exported from your own ComfyUI (Workflow → Export (API)) into
  a preset: the usual nodes are recognised — the text encoders behind the
  sampler's positive and negative, the seed, the latent's size and length, the
  node that saves, an image loader for a start picture — and written down in
  preset.json, for you to review. What was not found is said.

  --id <name>           The preset's id and folder (default: the file's name)
  --name <text>         What it is called in the editor
  --to <dir>            The preset store to write into (default: workflows/ in the data
                        folder — NEAREDIT_DATA_DIR, or NearEdit's own data/)
  --force               Replace a preset of that id

nearedit generate check [preset] [--run] [--url http://host:port]

  Check a ComfyUI preset (default: still) against your ComfyUI: is it there,
  does it have every node, model and sampler the workflow names, do the
  preset's inputs exist. With --run, a smallest-possible generation is made
  and thrown away. Exits 0 when every step passed.

  --run                 Also generate once: the smallest size, the fewest steps
  --url <address>       Your ComfyUI, when COMFYUI_URL is not set

  See docs/app-spec/GENERATE.md and GENERATE-SETUP.md. Needs COMFYUI_URL
  (or OLLAMA_URL with an image model, or GENERATE_COMMAND).`,
};
