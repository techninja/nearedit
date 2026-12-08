# EDL — Blocks Only Some Clips Carry

Part of the timeline document's schema ([EDL.md](./EDL.md)): the three
blocks that make a clip something written rather than filmed. A clip has
at most one of them. Their operations are in
[EDL-OPERATIONS.md](./EDL-OPERATIONS.md); other blocks a clip may carry
are described with their features — captions ([CAPTIONS.md](./CAPTIONS.md)),
the person cutout ([CUTOUT.md](./CUTOUT.md)), a credit
([STOCK.md](./STOCK.md)), a generated clip's description
([GENERATE.md](./GENERATE.md), [SPEECH.md](./SPEECH.md)).

## web

```json
{ "recipe": { "url": "https://example.com", "steps": [] }, "key": "3fa9c1d07be24a6f8e15",
  "title": "Example Domain" }
```

Only a **web clip** has this field — a clip whose picture is a scripted
recording of a web page, see [WEBCLIP.md](./WEBCLIP.md). Every other clip
has no `web` at all, so documents without web clips are unchanged.

| Field  | Type   | Notes                                                        |
| ------ | ------ | ------------------------------------------------------------ |
| recipe | object | The page and the steps to play on it; the source of truth. Always stored normalised (`normalizeRecipe`, `src/utils/web/`): every default filled in |
| key    | string | Key of the recording `sourceFile` points at: 20 hex digits, `''` = not recorded yet |
| title  | string | The page's title, for labels; at most 300 characters         |

- `isWebClip(clip)` is true when `web.recipe.url` is set. A block whose
  recipe has no address yet is kept as data, and the clip is not a web clip.
- The clip's source is the recipe's **score** — `webDuration(clip, fps)`,
  which is also exactly how long its recording is. Its window lies inside
  `0 … webDuration` ([invariant 2](./EDL.md#invariants)), whatever a `sourceDurations` map says
  about the file. Until it is recorded the clip is a `placeholder` of that
  length with no `sourceFile`.
- **Stale** (`isStale(clip, fps)`): `web.key` is not `recipeKey(web.recipe,
  fps)` — never recorded, or the recipe or the document's `fps` changed
  since. The old recording keeps playing until a new one is set.
- `validateEdl` checks the block's shape and that the recipe is in
  normalised form. Whether the recipe can be recorded — an address, steps
  with their targets — is `validateRecipe`'s question, not the document's:
  a recipe is saved while it is still being written.
- `web`, and on a web clip `sourceFile` and `sourceIn`, are not written by
  `updateClip`; they belong to the [web clip
  operations](./EDL-OPERATIONS.md#web-clips), slip and trim.

## music

```json
{ "song": { "bpm": 120, "bars": 4, "parts": [] }, "key": "9be1c4d07be24a6f8e15" }
```

Only a **music clip** has this field — a clip whose sound is written, not
recorded: drum patterns and synth lines that NearEdit's own engine renders,
see [MUSIC.md](./MUSIC.md). Every other clip has no `music` at all.

| Field | Type   | Notes                                                         |
| ----- | ------ | ------------------------------------------------------------- |
| song  | object | Tempo, parts, mix; the source of truth. Always stored normalised (`normalizeSong`, `src/utils/music/`): every default filled in |
| key   | string | Key of the rendering `sourceFile` points at: 20 hex digits, `''` = not rendered yet |

- `isMusicClip(clip)` is true when `music.song` is an object — `{}` is a
  song, four empty bars. A music clip sits on an audio track.
- The clip's source is its **song**: `musicDuration(clip)` =
  `songSeconds(song)`, bars and tail, whatever a `sourceDurations` map says
  about the file. That is rarely a whole number of frames; a clip that
  shows the whole song is the whole frames that fit. Until it is rendered
  the clip is a `placeholder` of that length with no `sourceFile`.
- **Stale** (`isStaleMusic(clip)`): `music.key` is not `songKey(music.song)`
  — never rendered, or the song changed since. The frame rate plays no
  part. The old rendering keeps playing until a new one is set.
- `validateEdl` checks the block's shape and that the song is in
  normalised form; `validateSong` says what an author got wrong.
- `music`, and on a music clip `sourceFile` and `sourceIn`, are not written
  by `updateClip`; they belong to the [music clip
  operations](./EDL-OPERATIONS.md#music-clips), slip and trim.
- A clip is a web, a music or an element clip, never two: `validateEdl`
  refuses that, and on load `web` wins over `music`, either over `element`.

## element

```json
{ "kit": { "id": "acme", "key": "5d0c9be1c4d07be24a6f" }, "id": "lower-third",
  "slots": { "name": "Ada Lovelace" }, "design": { "kind": "overlay", "layers": [] } }
```

Only an **element clip** has this field: one instance of an element of a
brand kit ([BRAND.md](./BRAND.md)). `design` is that element with the kit's
tokens filled in, so the clip draws with no kit at hand; `slots` fills its
blanks; `kit.key` is the revision of the kit it came from. `cleanElement`
reads the block on load — bounded, kept when it holds a design object — and
`validateEdl` accepts exactly that. The clip names no file, its source is
unbounded like a title's, and `updateClip` cannot write `element`.
