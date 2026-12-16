# EDL Operations

The editing operations on a timeline document ([EDL.md](./EDL.md) is the
schema). Every edit is a pure function `(edl, ...args) => edl` in
`src/utils/edl/`, exported from `src/utils/edl/index.js`. An operation never
mutates its input and shares everything it did not change: untouched tracks
and clips keep their identity, and an operation that changes nothing returns
the very same document. Flags (snapping, ripple, auto-crossfade, linked) are
passed in a trailing options object.

The UI pushes the previous document onto the undo stack (`createHistory`
stores references, not copies), calls the operation, and stores the result.
A drag calls the operation on every pointer move with the document the drag
started from. The AI director never returns a whole document: it returns a
**DirectorResult** (see API.md) that `applyDirectorResult(edl, result)`
merges in, so every automated edit is one undoable step that the user can
then hand-tune.

## Modules

| Module | Operations |
| ------ | ---------- |
| `factory.js`, `defaults.js`, `clipKind.js` | Defaults, enumerations (`BLEND_MODES`, `FADE_CURVES`, `TEXT_ANIMATIONS`, `TEXT_UNITS`), ids, `createClip`, `createTrack`, `createEdl`, `clipKind` |
| `query.js` | Lookups: `findClip`, `clipsAt`, `allClips`, `timelineDuration`, `snapToFrame`… |
| `normalize.js`, `savedDocument.js` | `normalizeEdl`; `toSavedDocument` / `fromSavedDocument` (document + view fields) |
| `validate.js` | `validateEdl` |
| `move.js` | `moveClips` — in time and between tracks of one type |
| `trim.js` | `trimClipStart`, `trimClipEnd` (optional ripple) |
| `split.js` | `splitClips` |
| `clipEdit.js` | `deleteClips`, `slipClip`, `setClipFades`, `updateClip` |
| `cutout.js` | [Person cutout](#person-cutout): `setCutout`, `attachCutout`, `cutoutNeeds`, `canCutout`; `cutoutState` |
| `generated.js`, `generatedTakes.js`, `generatedQuery.js` | [Generated clips](#generated-clips): `insertGenerated`, `updateGenerate`; `attachTake`, `chooseTake`, `removeTake`; `generateNeeds`, `generatedClips`; `generateState`, `isGeneratedClip` |
| `credit.js`, `creditsCard.js` | [Credits](#credits): `setCredit`, `attachCredits`, `insertCredits`, `creditCards`; `credits`, `creditsText`, `creditsStatement` |
| `crossfade.js` | `settle` — overlap resolution used by every operation above and below |
| `ripple.js`, `gaps.js` | `rippleDelete`, `rippleDeleteRange`, `rippleInsert`, `closeGaps` |
| `snap.js` | `snapTime`, `snapEdges`, `snapMove`, `snapCandidates` |
| `trackOps.js`, `trackSettings.js` | `addTrack`, `removeTrack`, `moveTrack`; `updateTrack`, `renameTrack`, `toggleTrackMute/Solo/Lock`, `setTrackVolume`, `setTrackOpacity`, `setTrackBlendMode` |
| `selection.js` | `expandSelection`, `groupClips`, `ungroupClips`, `linkClips`, `unlinkClips`, `clipsInRange`, `newClipIds` |
| `clipboard.js`, `attributes.js` | `copyClips`, `pasteClips`, `duplicateClips`; `pasteAttributes` |
| `insert.js`, `generator.js` | `insertMedia`, `insertTitle`; `insertGenerator`, `updateGenerator` |
| `webClip.js`, `webZoom.js` | [Web clips](#web-clips): `insertWebClip`, `updateWebRecipe`, `setWebRecording`, `webClips`, `staleWebClips`; `applyWebZoom`, `clearWebZoom` |
| `musicClip.js` | [Music clips](#music-clips): `insertMusicClip`, `updateSong`, `setMusicRendering`, `musicClips`, `staleMusicClips` |
| `elementClip.js`, `elementDetach.js`, `elementFonts.js` | [Element clips](#element-clips): `insertElement`, `updateElementSlots`, `restyle`, `elementClips`, `staleElements`; `detachElement`; `syncFonts` |
| `captions.js`, `captionStyle.js`, `captionQuery.js` | [Captions](#captions): `setCaptions`, `captionAllSpeech`, `setCaptionWords`; `setCaptionStyle`, `patchCaptionStyle`; `canCaption`, `captionInfo`, `captionedClips`, `captionsWithoutWords` |
| `animate.js`, `easing.js` | Keyframe evaluation: `resolveClip`, `valueAt`, `clipLocalTime`, `getPath`, `setPath`, `EASINGS` |
| `keyframes.js`, `autoKey.js` | `setKeyframe`, `removeKeyframe`, `moveKeyframe`, `setKeyframeEase`, `removeKeyframesAt`, `moveKeyframesAt`, `clearKeyframes`; `setValueAt`, `setAnimated` |
| `keyframeQuery.js`, `clipPaths.js` | `isAnimated`, `keysOf`, `animatedPaths`, `listKeyframes`, `keyframeTimes`, `nextKeyframeTime`, `previousKeyframeTime`, `keyTime`; `describePath` |
| `effects.js` | `addEffect`, `removeEffect`, `moveEffect`, `updateEffect`, `setEffectEnabled`, `effectsOf` |
| `levels.js`, `fadeCurves.js`, `gainEnvelope.js` | `fadeFactor`, `videoOpacity`, `clipGain`; `fadeInLevel`, `fadeOutLevel`; `gainEnvelope`, `hasGainEnvelope` |
| `markers.js`, `regions.js` | Markers and regions |
| `apply.js` | `applyDirectorResult` |
| `history.js` | `createHistory` — undo / redo |

Internal building blocks: `time.js`, `immutable.js`, `clipMath.js`,
`fades.js`, `place.js`, `session.js`, `partners.js`, `links.js`,
`shift.js`, `trimLimits.js`, `placement.js`, `overlayClip.js`,
`sanitize.js`, `jsonBag.js`, `keyList.js`, `effectList.js`,
`effectStack.js`, `keyEdit.js`, `clipPatch.js`, `normalizeClip.js`,
`normalizeMarks.js`, `fragment.js`, `validateClip.js`, `validateExtras.js`,
`validateMarks.js`, `elementInsert.js`, `fontEnums.js`, `generatedClip.js`
(a generated clip and its block kept in step), `captionField.js`
(the captions fields as data), `kinds.js` (the part of the barrel for web,
music, element clips and captions). The `web` field as
data (`cleanWeb`, `checkWeb`, the window fit) is `src/utils/web/field.js`,
the `music` field `src/utils/music/field.js`, the `element` field
`src/utils/brand/field.js`. `types.js` holds the shared JSDoc types (`Edl`, `Track`,
`Clip`, `Effect`, `Keyframe`, `Marker`, `Region`) and `testkit.js` the
fixtures for tests (`testEdl`, `testClip`, `deepFreeze`, `assertValid`).

## Keyframes

Times passed to these operations are **timeline times**; keys are stored in
clip-local source time. New and moved keys land on the frame grid, and "the
key at a time" is the nearest one within half a frame. A path that cannot be
animated in that clip, or a value that does not suit it, changes nothing.

| Operation | What it does |
| --------- | ------------ |
| `setKeyframe(edl, clipId, path, time, value, { ease }?)` | Add a key, or replace the value of the one at that time (its time and, unless given, its easing are kept) |
| `removeKeyframe(edl, clipId, path, time)` | Remove the key at a time. Removing a property's last key leaves the property at that key's value |
| `moveKeyframe(edl, clipId, path, fromTime, toTime)` | Re-time a key; a key at the destination is replaced |
| `setKeyframeEase(edl, clipId, path, time, ease)` | Easing of the segment leaving a key |
| `removeKeyframesAt(edl, clipId, time, paths?)`, `moveKeyframesAt(edl, clipId, fromTime, toTime, paths?)` | The same for every key the clip has at a time — one marker on the timeline |
| `clearKeyframes(edl, clipId, path?)` | Drop the keys of one property or of the whole clip; properties return to their plain values |
| `setValueAt(edl, clipId, path, value, time?)` | Auto-key: writes a key at `time` when the property is animated, the plain value when it is not. Works for every writable field and parameter; `null` removes a plain parameter |
| `setAnimated(edl, clipId, path, on, time?, { value, ease }?)` | On: first key at `time` with the current value (`value` for a parameter that is not stored). Off: keys removed, the property keeps the value it has at `time` |
| `listKeyframes(clip, path?)` | Every key as `{ path, index, time, t, v, ease, inside }`, in timeline order |
| `keyframeTimes(clips, { path, within }?)` | Distinct timeline times of a clip's (or several clips') keys; `within` (default true) keeps only those inside the clip |
| `nextKeyframeTime(clips, time, filter?)`, `previousKeyframeTime(…)` | The key time after / before a time, or `null` |
| `isAnimated(clip, path)`, `keysOf(clip, path)`, `animatedPaths(clip)`, `keyTime(clip, t)`, `describePath(clip, path)` | Queries |

## Effects

A target is `{ clipId }` or `{ trackId }` (a bare string is a clip id).

| Operation | What it does |
| --------- | ------------ |
| `addEffect(edl, target, type, { params, enabled, index, effectId }?)` | Add an effect with a fresh id (or `effectId`, e.g. `newId('fx')`, when it is free) at `index` (default last) |
| `removeEffect(edl, target, effectId)` | Remove it; on a clip the keyframes of its parameters go with it |
| `moveEffect(edl, target, effectId, toIndex)` | Reorder |
| `updateEffect(edl, target, effectId, { params, enabled, type })` | Merge parameters key by key (`null` removes one), set `enabled`, switch `type` |
| `setEffectEnabled(edl, target, effectId, enabled?)` | Enable / disable (toggles without a value) |
| `effectsOf(edl, target)` | The stack |

## Generators, attributes, track settings

| Operation | What it does |
| --------- | ------------ |
| `insertGenerator(edl, { type, params, seed }, { time, duration, trackId, label, autoCrossfade, clip }?)` | Add a generator clip, placed like a title: on the front-most video track when it is free there, otherwise on a new top track; with `trackId` under the normal overlap rules. `clip` is an `updateClip`-style patch for its look |
| `updateGenerator(edl, clipId, { type, seed, params })` | Merge parameters, set the seed, or switch the type (which resets the parameters and drops their keyframes) |
| `updateClip(edl, clipId, patch)` | Also `blendMode`, `fadeInCurve`, `fadeOutCurve`, `generator`, `effects` (whole list), `keyframes` (by path) and the new `text` fields. Never `web`, `music`, `element` or `captions`, nor a web or music clip's `sourceFile` and `sourceIn` |
| `pasteAttributes(edl, source, clipIds, parts?)` | Copy `transform`, `effects`, `keyframes`, `blendMode`, `fades` and/or `text` style from one clip (id, clip or clipboard payload) onto others. `captions: true` in `parts` — never by default — also copies whether captions are on, through `setCaptions`; a clip's own words are never copied |
| `setTrackOpacity`, `setTrackBlendMode`, `updateTrack` | Track compositing settings |
| `gainEnvelope(track, clip, { step, from, to }?)`, `hasGainEnvelope(clip)` | A clip's gain sampled at even steps; whether it needs more than two linear ramps |

## Web clips

A web clip carries `web: { recipe, key, title }` ([EDL.md](./EDL-BLOCKS.md#web),
[WEBCLIP.md](./WEBCLIP.md)). The recipe library itself — `normalizeRecipe`,
`validateRecipe`, `compileScore`, `recipeKey`, `zoomKeyframes` — is
`src/utils/web/`.

| Operation | What it does |
| --------- | ------------ |
| `insertWebClip(edl, recipe, { time, trackId, autoCrossfade, label }?)` | Add a placeholder as long as the recipe's score, carrying the normalised recipe, not recorded yet. Placed like a generator; labelled with the host of the address. Unchanged without an `http(s)` address |
| `updateWebRecipe(edl, clipId, recipe, { autoCrossfade }?)` | Replace the recipe (a whole recipe, or a function of the current one). A clip that showed the whole score follows the new one in length; a trimmed clip keeps its window, brought inside the new score. `sourceFile` and `web.key` stay: the clip is stale, not empty |
| `setWebRecording(edl, clipId, { file, key, duration, title })` | Point a web clip at a finished recording: `sourceFile`, `web.key`, `web.title`, `placeholder: false`. The window is fitted to `duration` by the same rule when the recording is the one the recipe asks for; a recording of an earlier recipe is shown without changing the clip's length |
| `applyWebZoom(edl, clipId, track, options?)` | Write `zoomKeyframes(track, frame, options)` to `transform.scaleX`, `scaleY`, `x`, `y`, replacing the keys those paths had. The frame is the document's `resolution` |
| `clearWebZoom(edl, clipId)` | Remove the keys of those four paths |
| `webClips(edl)`, `staleWebClips(edl)` | Every web clip, and those that need recording at the document's `fps`, as `{ clip, track }` |
| `isWebClip(clip)`, `isStale(clip, fps)`, `webDuration(clip, fps)`, `stepMarks(clip, fps)` | Queries: is it one, does it need recording, how long is its source, where its steps begin (`{ time, label, do, index }` in the clip's source time, for ticks) |

A clip that grows because its recipe grew is an incoming clip like a
trimmed one: over a neighbour it cross-fades or overwrites. Every other
operation treats a web clip like footage whose source is its score — both
halves of a split keep the recipe and the key, a pasted or duplicated clip
is the same recording again, and trim, slip and slip-trim stop at `0` and
at `webDuration`. Like every edit, these leave a clip on a locked track
alone.

## Music clips

A music clip carries `music: { song, key }` ([EDL.md](./EDL-BLOCKS.md#music),
[MUSIC.md](./MUSIC.md)). The song library itself — `normalizeSong`,
`validateSong`, `songSeconds`, `songKey`, the engine, the theory helpers,
MIDI — is `src/utils/music/`.

| Operation | What it does |
| --------- | ------------ |
| `insertMusicClip(edl, song, { time, trackId, autoCrossfade, label }?)` | Add a placeholder as long as the song (the whole frames of it), carrying the normalised song, not rendered yet, with `intent: 'music'`. It goes on the first unlocked audio track that is free in that span, else on a new audio track at the bottom; with `trackId` (an audio track) under the normal overlap rules. Labelled with the names of the song's parts. Anything that is not a song object is the empty song |
| `updateSong(edl, clipId, song, { autoCrossfade }?)` | Replace the song (a whole song, or a function of the current one). A clip that showed the whole song follows the new one in length; a trimmed clip keeps its window, brought inside the new song. `sourceFile` and `music.key` stay: the clip is stale, not silent |
| `setMusicRendering(edl, clipId, { file, key, duration })` | Point a music clip at a finished rendering: `sourceFile`, `music.key`, `placeholder: false`. The window is fitted to `duration` by the same rule when the rendering is the one the song asks for; a rendering of an earlier song is played without changing the clip's length |
| `musicClips(edl)`, `staleMusicClips(edl)` | Every music clip, and those that need rendering, as `{ clip, track }` |
| `isMusicClip(clip)`, `isStaleMusic(clip)`, `musicDuration(clip)` | Queries: is it one, does it need rendering, how long is its source |

Everything said of web clips holds here too: a clip that grows with its
song is an incoming clip; both halves of a split keep the song and the
key; a pasted or duplicated clip is the same rendering again; trim, slip
and slip-trim stop at `0` and at `musicDuration`; a clip on a locked track
is left alone.

## Element clips

An element clip carries `element: { kit, id, slots, design }`
([EDL.md](./EDL-BLOCKS.md#element), [BRAND.md](./BRAND.md)). Kits, tokens, the
element language and its expansion are `src/utils/brand/`. `kit` below is
an **effective kit**, as `resolveKit(chain)` returns it.

| Operation | What it does |
| --------- | ------------ |
| `insertElement(edl, kit, elementId, slots, { time, duration, trackId, ripple, label }?)` | Add one clip carrying `resolveElement(kit, elementId)` and the slots the element has. An **overlay** is placed like a title. A **segment** takes its own time: a gap as long as it is opened at `time` on every unlocked track and the clip goes on the bottom video track (`ripple: false` lays it over the picture instead). A **transition** is centred on the cut nearest to `time` — the moment it covers the frame on the cut. `duration` defaults to the element's own; the label is its first filled slot |
| `updateElementSlots(edl, clipId, slots)` | Merge texts into the clip's slots (`''` empties one). A label that was the clip's own first slot follows |
| `restyle(edl, kit, clipIds?)` | Give every element clip (or those named) the design of its element as `kit` defines it now, and the kit's id and key. Slots are kept — one the new element no longer has stays in the block, unused — and nothing outside `element` changes. A clip whose element the kit does not have is left as it is |
| `staleElements(edl, kit)` | The element clips that are out of date, as `{ clip, track, reason }`: `outdated` (another revision or another kit — `restyle` updates them) or `missing` (the kit has no such element) |
| `detachElement(edl, clipId, { measure, sizeOf }?)` | Replace the clip by the ordinary clips that draw it — titles, shapes, pictures — as one group: the back-most takes its place, the others go on the free tracks directly above and on new tracks put there. They carry the clip's position, size and opacity; its own fades, effects, blend mode, rotation, crop and keyframes are not carried over. Text is laid out with `measure` (a canvas's) when given, otherwise by estimate |
| `elementClips(edl)`, `isElementClip(clip)`, `elementSpan(track, clip)` | Queries: every element clip; is it one; the run it plays in |
| `syncFonts(edl, dropped?)` | Bring `edl.fonts` in step with the designs: files they name are listed; of the `dropped` faces those nothing uses any more are removed |

An element's motion is timed from the start and the end of its **run**:
element clips that touch on one track and carry the same element (kit key,
id, slots, design) play as one, so both halves of a split keep the element
and nothing on screen changes; a piece that is moved away, or whose
neighbour is deleted, arrives and leaves on its own again. Trim, slip and
slip-trim are free — the source is unbounded; a pasted or duplicated clip
is another instance. `insertElement`, `restyle`, paste and
`applyDirectorResult` keep the document's `fonts` table in step; entries
nobody dropped are never removed. Like every edit, these leave a clip on a
locked track alone.

## Captions

A clip that plays video or sound may carry `captions: { on, words? }`, the
document `captions: { style }` ([CAPTIONS.md](./CAPTIONS.md)). A clip and
the clip it is linked to on the other kind of track are **one voice**: an
operation may name either, reads whichever holds the block, and writes it
on the **sound clip** (the other loses its own). Nothing changes on a
locked track — for a pair, when either of the two is locked. The style
library itself (`CAPTION_STYLE`, presets, `resolveCaptionStyle`) is
`src/utils/captions/`.

| Operation | What it does |
| --------- | ------------ |
| `setCaptions(edl, clipIds, on = true)` | Switch captions on or off for any number of clips in one step. Off, a clip that carries no words has no `captions` field left. Clips that cannot have captions (titles, generators, stills, elements, placeholders) and unknown ids are left alone |
| `captionAllSpeech(edl, hasWords?)` | Switch on every clip on an audio track that plays a file and has words: `hasWords(clip)` says whether its file has a transcript (not asked for a clip that carries words). Without it every sound clip is switched on, music clips excepted |
| `setCaptionWords(edl, clipId, words)` | Give a voice words of its own — `[[start, end, text], …]` in source seconds, or `{ start, end, word }` objects; stored in time order, to the millisecond, at most 20 000 — instead of its file's transcript. `null`, or nothing usable, removes them |
| `setCaptionStyle(edl, style)` | The timeline's style: a preset's name or a style, stored as its preset and what differs (`normalizeCaptionStyle`). `null` removes it: captions are drawn with the default, `clean` |
| `patchCaptionStyle(edl, path, value)` | One field by its path in `CAPTION_STYLE` (`size`, `highlight.color`…), coerced to its type and range; a value that cannot be used changes nothing, `null` returns the field to what the preset says. `preset` switches preset as it comes, dropping what differed |
| `canCaption(clip, track)` | Whether a clip can have captions at all |
| `captionInfo(edl, clipId)` | For an inspector: `{ can, on, carrierId, ownWords, file, heard }` — `carrierId` is the clip that holds the block, `ownWords` how many words the voice carries itself (0: the transcript of `file` is shown), `heard` whether its captions are drawn (on, and its track sounds) |
| `captionedClips(edl)` | The clips whose captions are on, muted or not — each voice once, as `{ clip, track }` of the clip that carries it |
| `captionsWithoutWords(edl, hasWords)` | Of those, the ones with nothing to show: no words of their own and no transcript of their file |
| `captionVoices(edl)`, `voicesAt(edl, time)`, `voiceFiles(edl)` | What is drawn: the voices that are heard (pieces of a split clip that play on are one), those sounding at a time, and the files whose transcripts they need |

Every edit a clip survives, its captions survive: the block travels with
the clip, and its words are in source seconds like keyframes, so move,
trim, slip, slide, ripple and paste need no bookkeeping. Both halves of a
split share one block — the words are not copied — and play as one voice
until one of them is moved, slipped or trimmed. A pasted clip is read like
any loaded one. Loading lets clips with equal words share one list again.

## Person cutout

A clip that plays a video file may carry `cutout: { on, mode, feather,
shrink, blur, made? }` ([CUTOUT.md](./CUTOUT.md#in-the-document)): its
settings, and `made` — the cutout file a finished job made for it. The
settings table, the ranges a timeline uses and time inside a cutout file
are `src/utils/cutout/`.

| Operation | What it does |
| --------- | ------------ |
| `setCutout(edl, clipIds, patch = true)` | Switch the cutout on or off and change settings for any number of clips in one step. `patch` is `true` / `false` or any of `{ on, mode, feather, shrink, blur }`; a value that cannot be used leaves its setting alone. Switched off, a clip keeps its settings and `made`; a block that says nothing (off, defaults, nothing made) is removed. Clips that cannot be cut out and clips on locked tracks are left alone |
| `attachCutout(edl, made)` | Attach a finished `cutout` job's result — `{ file, key, source, start, end, fps, width, height, frames }`; it must name `source`, the media file — to every clip with cutout on that plays that file and is covered by it: clips of one file share one cutout, the newest wins. A clip it does not cover whole takes it when it holds more of the clip than what the clip has. Clips on locked tracks get it too. Not an edit a person made: commit it with `{ record: false }` |
| `cutoutNeeds(edl)` | What to ask the server for: `[{ path, start, end, fps, frames, clips, waiting }]`, the ranges of `cutoutRanges(edl)` — one per media file, a second of margin each side — in which a clip is not ready. `clips` are all the clips the cutout is for, `waiting` those not ready |
| `cutoutState(clip, fps?)` | `off`, `missing` (nothing made for the file the clip plays), `stale` (made, but the clip's source window reaches beyond it — or, with `fps` given, it was made at another rate) or `ready` |
| `canCutout(clip, track)` | Whether a clip can be cut out: it plays a video file on a video track |

`updateClip` cannot write the block, and `pasteAttributes` does not copy
it. Every edit a clip survives, its cutout survives: split, trim, slip,
copy and paste carry the block, both halves of a split share it, and a
clip trimmed or slipped beyond what was made is `stale` until
`cutoutNeeds` has been answered again. Relinking a clip to another file
(`updateClip` with `sourceFile`) leaves its cutout `missing`.

## Generated clips

A clip that is described instead of filmed carries `generate: { kind,
prompt, negative, preset, settings, seed, start, key, takes, take }`
([GENERATE.md](./GENERATE.md#in-the-document)): a description, the takes
that were made of it, and which one plays. The block, the key, takes,
presets and their knobs are `src/utils/generate/`.

| Operation | What it does |
| --------- | ------------ |
| `insertGenerated(edl, spec, { time, duration, trackId, take, ripple })` | Put a generated clip on the timeline: at the end of the footage track by default (an audio track for speech), 5 s long. `spec` is the description, read as `describe` reads it; without a seed one is drawn. With `take` — the stand-in card `POST /generate/standin` answered — it is ordinary media from the first moment; without, a placeholder until a take is attached. A still gets a gentle move (`kenBurns` 1 → 1.08) |
| `updateGenerate(edl, clipId, patch)` | Change fields of the description; `settings` merges by name (`null` removes one); `kind` may change between `image` and `video`. A value that cannot be used leaves its field alone. The takes stay and the playing one keeps playing — the clip is then out of date — unless one of its takes was made from exactly the new description: that one plays again |
| `attachTake(edl, made, { ripple })` | Attach a finished take — the result of a `generate` job or of `/generate/standin` — to every clip whose description it was made from (clips with the same description share it), and to the clip the job named (`made.clipId`) even when its description has changed since. It plays at once. A card stands in only for a clip nothing was generated for; a result removes the card. Clips on locked tracks get it too. Not an edit a person made: commit it with `{ record: false }` |
| `chooseTake(edl, clipId, index)` | Play another take; the description's seed follows the take's |
| `removeTake(edl, clipId, index)` | Remove a take (its file stays on disk). The next one plays; with none left the clip is a placeholder again |
| `generateState(clip)` | `standin` (a card, or nothing yet), `ready`, `stale` (the playing take was made from another description); `''` for any other clip |
| `generateNeeds(edl)` | What to ask the server for: `[{ clipId, trackId, state, card, generate, width, height, fps, seconds }]` for every clip that is a stand-in or out of date — `generate` is the description, `card` says the stand-in card is missing or shows an earlier description |

The clip plays its take: `sourceFile` is the playing take's file, and
`updateClip` can write neither it nor the block. A take with a length (a
video, narration) bounds the clip as footage does: a clip that showed the
whole of the take it played — as many whole frames of it as fit — shows
the whole of the new one: its length follows, and with `ripple` what
comes after moves with it; any other keeps its window, brought inside
what there is. Every edit a clip survives, the block survives: both
halves of a split share it. The clip's `credit` follows the playing take
(`provider: 'generated'`), unless somebody wrote one by hand.

**Narration** ([SPEECH.md](./SPEECH.md)) is the kind `speech`: `generate:
{ kind, text, voice, speed, engine, key, takes, take }` on an audio track.

| Operation | What it does |
| --------- | ------------ |
| `insertSpeech(edl, script, { voice, speed, engine, time, trackId, gap, takes, ripple })` | Put a script on the timeline as one speech clip a paragraph (`splitParagraphs`: parted by an empty line; a script without one has a paragraph a line), end to end. On `trackId`, else on the first audio track with nothing from `time` on, else on a new track called "Narration". Each clip is as long as its text takes at a reading speed (`estimateSpeech`), or as the stand-in given for it in `takes` — one for each paragraph, in order; `gap` (up to a second) leaves a pause between paragraphs |
| `speechRun(track, clip)` | The narration that follows a speech clip closely on its track: the ids of the speech clips after it, each starting within a second of the end of the one before |
| `isSpeechClip(clip)`, `splitParagraphs(script)`, `estimateSpeech(text, speed)` | A clip of generated speech; the paragraphs of a script; the seconds a text takes |

The length of narration is a result: a speech clip nothing was made for
yet takes the length of its first take, whatever length it was given.
And when a speech clip's length follows a take — attached, chosen,
removed, or found again by `updateGenerate` — its run moves with its end
**without `ripple` too**, so paragraphs stay end to end; `ripple` decides
only whether the other tracks move, and `{ run: false }` leaves even the
run where it is. `updateGenerate(edl, clipId, patch, opts)` takes the
same options for the case that an earlier take plays again.

## Credits

A clip may carry `credit: { title, creator, creatorUrl, provider,
license, licenseUrl, url }` — what the timeline owes for what the clip
shows or plays. The field, the licences and the text are
[STOCK.md](./STOCK.md); the model is `src/utils/stock/`.

| Operation | What it does |
| --------- | ------------ |
| `setCredit(edl, clipIds, credit \| null)` | Write, replace or remove the credit of any number of clips in one step. The credit is read as `cleanCredit` reads it (text cut to its limit, web addresses only); `null`, or one that names no title, creator, licence or page, removes it. Clips on locked tracks are left alone |
| `attachCredits(edl, items)` | Give every clip **without** a credit the one its file asks for: `items` are media items, or any `{ filePath, source }`. A credit that is there is never replaced; clips on locked tracks get theirs too |
| `insertCredits(edl, kit, { title, note })` | Place the credits card — the kit's `credits` element, after everything else — or bring the cards that are there up to date: more credits than a card holds go on further cards, fewer take cards away, none owed takes the card away. Slots only: place, length and everything a person wrote in the heading stay |
| `creditCards(edl)` | The credits cards of a timeline, in time order |
| `credits(edl, { range })` | What the timeline owes: each source once, in the order of first appearance, with `clips`, `required`, `licenseName` and what else the licence asks for. Only clips that are seen or heard |
| `creditsText(edl, { format, heading, range })` | The credits as `txt` or `md` |

`insertMedia` gives the clips of an item that has a `source` their credit.
`updateClip` cannot write `credit`; a clip it relinks to another file
(`sourceFile`) loses the credit, which was for the file it played. Every
other edit keeps it: split, trim, slip, move, copy and paste.

## Editing rules

**Locked tracks.** A clip on a locked track is never moved, trimmed, split,
deleted, overwritten, rippled, keyframed or given effects, and nothing is
placed on a locked track. The one field that may change on such a clip is
`linkedClipId`: it is cleared, or re-pointed at the surviving half, when its
partner is deleted, split or cut away (invariant 5). A locked track's own
header settings — opacity, blend mode, effects — stay editable.

**Linked and grouped clips.** Linked partners move, trim, slip, split and
delete together; grouped clips move together. Every such operation takes
`linked: false` (and `moveClips` also `grouped: false`) to edit one clip
alone — that is how J- and L-cuts are made. Effects, keyframes, generator
settings and pasted attributes belong to one clip and are never mirrored to
its partner.

**Overlaps: cross-fade or overwrite.** The clips an operation moves, trims
or adds are its *incoming* clips. After the edit, on each changed track:

- An incoming clip that partially overlaps another clip (invariant 4's
  shape) forms a cross-fade pair with it — when auto-crossfade is on, or
  when the two were already cross-fading before the edit.
- Otherwise the incoming clip wins and what is under it is trimmed, split
  or removed (an overwrite edit). This happens when auto-crossfade is off,
  when one clip would lie inside the other or share an edge with it, and
  when a third clip already covers part of the overlap.
- An overwrite cuts the linked partner of the overwritten clip over the
  same time range, so a linked pair is always cut as one; the pieces on
  each side are linked to each other again. `linked: false` leaves the
  partner whole.

**Automatic and deliberate fades.** A fade is *automatic* when it exists
because of an overlap, *deliberate* when the user set it on a free edge.
Nothing is stored to tell them apart; the rule is: **an edge that
overlapped a neighbour in the document before the operation carried an
automatic fade.** After the operation each edge gets:

- the overlap length, if it overlaps a neighbour now;
- `0`, if it overlapped before and no longer does (pulling two cross-faded
  clips apart removes both fades);
- its previous value otherwise (deliberate), shortened only if it no longer
  fits beside the fade on the other edge (invariant 3).

A deliberate fade that an overlap replaces is gone once that edit is
committed; while a drag is in progress every pointer move starts from the
original document, so backing out of the overlap restores it.
`setClipFades` cannot change an edge that is cross-fading — move or trim
the clip to change the cross-fade length. Fade curves are independent of
all this: they stay with the clip and shape whatever fade its edge has.

**Source windows.** Trimming a start moves `sourceIn` by the same amount,
slipping shifts the window, and every cut (split, overwrite, ripple) gives
each piece the part of the window it covers — on every kind of clip, so
footage, keyframes and generator motion never slide against the timeline.
Both halves of a split keep the whole effect stack and every keyframe;
effect ids only have to be unique within a clip, so they are kept.

**Trim limits.** For video and audio, `sourceIn` never goes below 0 and
`sourceOut` never passes the source duration when a `sourceDurations` map
is supplied. A web clip's source duration needs no map: it is its score,
and a music clip's its song (`sourceLimit` in `time.js`). A clip keeps at least one frame and stays
longer than the cross-fade on its other edge. Generators, titles, images
and other placeholders trim and slip freely: their source is unbounded.

**Splits and cross-fades.** While two clips cross-fade they are fused: a
split at a time inside the cross-fade leaves those two clips alone (a half
would end up inside the other clip). Ripple edits must open every track at
one time, so there a cross-fade under the cut becomes a hard cut: the
outgoing clip ends at that time and the incoming one starts at it. A clip
that only bridges two others — fading in over one and out under the next,
which meet exactly at the cut — is removed by such a cut.

**Ripple.** `rippleDelete` closes the hole a deletion leaves — the time the
deleted clips covered that no remaining clip on their tracks still covers —
on the tracks that lost a clip (`scope: 'track'`) or on every unlocked track
together with the markers (`scope: 'all'`). `rippleInsert` and
`rippleDeleteRange` open or remove time on every unlocked track (or the
given ones). Clips that ripple are incoming clips and follow the overlap
rules above.

**Copy and paste.** A clipboard payload carries whole clips — effects,
keyframes, generator, text, source window — and is sanitised like any
loaded clip when pasted. Pasted and duplicated clips get fresh clip ids and
keep their effect ids.

**Paste attributes.** A pasted block (`transform`, `effects`, `text`)
replaces the target's values. Unless `keyframes` is pasted too, the
target's own keyframes on that block are removed so the pasted values show.
Pasted keys keep their distance from the start of the clip; keys that
address nothing in the target are dropped. Fade lengths are fitted: an edge
that is cross-fading keeps its overlap. With no `parts`, everything is
pasted (the text style only from a title); the words of a title stay.

**Director results.** `applyDirectorResult` normalises the fragment's
clips — v3 fields included — and maps fragment tracks to the Nth track of
their type, creating missing tracks below the existing ones. A fragment
clip keeps its id when that id is free in the document — so clips an action
rewrites in place stay selected — and gets a fresh one when it clashes or
repeats; links and groups inside the fragment are kept either way.

`replace` removes the clips on unlocked tracks and all markers first, and
the tracks adopt the result's layout: each row is named as the result names
it, a row that carries the `trackId` of an existing track stays on that
track (its mute, solo, volume, opacity, effects and lock travel with it),
and tracks the result does not mention follow the rows it does. `append`
starts at the end of the timeline; `prepend` and `insert` ripple-insert the
fragment's length at 0 / `at`; `range` cuts `range` out and ripples later
clips by the difference in length. A locked target track is never written
or renamed — its fragment clips go to a new track. An unknown mode, or a
mode whose position is missing, falls back to `append`.
