# Music Clips — a Drum Machine and a Synth in the Timeline

A **music clip** is a clip whose sound is written, not recorded: a tempo, a
few parts — drum patterns on a step grid, synth lines as notes — and the
settings of the instruments that play them. NearEdit's own synth turns that
into audio. It is to sound what generators are to the picture: nothing to
import, everything editable afterwards, and something the director can
write directly when a piece needs a score
([DIRECTOR-SCORE.md](./DIRECTOR-SCORE.md)).

```text
song (in the clip) ─► engine (pure JavaScript: voices, filters, effects, mix) ─► .wav
            the same code in the browser (audition while editing) and on the
            server (the file the preview plays and the render mixes)
```

**Why its own engine.** The preview and the render must sound the same. The
usual browser libraries need Web Audio, which the server does not have;
native synthesisers would be a second implementation with a second sound.
One engine written in plain JavaScript runs in both places and, because
both run the same arithmetic, produces **the same samples**:
`tests/music/parity.test.js` renders five songs in Node and in Chromium
and compares their hashes. An eight-part song renders about 30 times
faster than real time in Node; typical songs 40 to 50 times.

## The song

Stored in the clip as `clip.music.song`. The smallest song is `{}` — four
empty bars at 120 BPM.

| Field | Type | Default | Notes |
| ----- | ---- | ------- | ----- |
| `bpm` | number | 120 | 40..240 |
| `beatsPerBar` | integer | 4 | 2..12 |
| `bars` | integer | 4 | Length of the song, 1..512 (and at most 20 minutes) |
| `swing` | number | 0 | 0..0.75: how late every second 16th falls, as a share of a 16th |
| `key`, `scale` | string | `C`, `minor` | For the editor's helpers and the director; the engine plays the notes it is given |
| `tail` | seconds | 2 | Ring-out rendered after the last bar, 0..30 |
| `master` | object | below | The mix bus |
| `parts` | part[] | `[]` | At most 16 |

`master`: `{ volume: 0.8, reverb: { size: 0.5, decay: 0.5 }, delay: { beats:
0.75, feedback: 0.35 } }`. A limiter with a ceiling of −1 dBFS always sits
last: a song cannot clip.

### Parts

Every part has `id`, `name`, `kind` (`drums` or `synth`), `mute`, `volume`
(0..1.5), `pan` (−1..1), `reverb` and `delay` (send amounts, 0..1),
**`bars`** — the length of the part's own loop — and **`play`**, the bar
ranges where it sounds (`[[0, 8], [12, 16]]`; empty = everywhere; its loop
starts again at the start of every range). A part shorter than the song
repeats: a one-bar drum pattern under a four-bar chord progression is two
parts with `bars` 1 and 4. Without `bars`, a part is as long as its
longest lane or its last note.

**Drums** add `kit` and `steps` (per bar: 8, 12, 16, 24 or 32) and
`lanes`, one string per drum, one character per step:

```json
{ "kind": "drums", "kit": "808", "steps": 16, "bars": 1,
  "lanes": { "kick":  "X...x...X...x...",
             "snare": "....X.......X..o",
             "hat":   "x.x.x.x.x.x.x.xx" } }
```

`.` rest, `o` soft, `x` normal, `X` accent; spaces and bar lines may be
written for the eye. The drums of a kit are data (`KITS`), thirteen lanes:
`kick`, `snare`, `clap`, `rim`, `hat`, `openHat`, `tomLow`, `tomMid`,
`tomHigh`, `crash`, `ride`, `cowbell`, `shaker`. An open hat is cut off by
the next closed one.

**Synths** add `preset`, `params` (what differs from the preset),
`transpose` (semitones) and `notes`:

```json
{ "kind": "synth", "preset": "bass", "bars": 4,
  "notes": [[0, 0.5, 33, 0.9], [1, 0.5, 33, 0.7], [2.5, 1, 36, 0.8]] }
```

A note is `[beat, length, pitch, velocity]`: beats from the start of the
part's loop, length in beats, pitch as a MIDI note number (60 = middle C;
a name such as `"C4"` is accepted and stored as its number), velocity
0..1. At most 4000 notes per part. Swing moves every note that falls on an
off-beat 16th, not only drum steps.

### Instruments

One synth design plays every preset — two oscillators (sine, triangle,
saw, pulse, noise) with detune, unison and a sub, optional FM between
them, a resonant filter (12 or 24 dB low-pass, band- or high-pass) with
its own envelope and key tracking, an amplitude envelope, an LFO for
vibrato, filter movement or pulse width, glide, drive, and a pitch
envelope (`pitchEnv`, `pitchTime`: a note starts that many semitones from
its pitch and reaches it in a straight line; 0 — every preset — is off).
Its parameters are a
schema (`SYNTH_PARAMS`), like a generator's, so the editor's controls and
the director's vocabulary come from one table. `PRESETS` name useful
corners of it: `bass`, `sub`, `acid`, `pluck`, `keys`, `organ`, `pad`,
`strings`, `lead`, `bell`, `arp`.

Drums are synthesised too — a sine with a falling pitch for a kick, noise
through filters for snares and hats — so no samples are shipped. `KITS`:
`808`, `909`, `acoustic`, `lofi`.

## The engine

`src/utils/music/` — isomorphic, pure, no dependencies.

- `normalizeSong(raw)`, `validateSong(song)` — like a web clip's recipe:
  never throws, bounds everything, problems come with their path.
- `songSeconds(song)` — bars × beats × 60 / bpm, plus the tail
  (`musicSeconds` without it).
- `beatTimes(song)` / `barTimes(song)` / `stepTimes(song)` — for the
  timeline's snapping.
- `createRenderer(song, { sampleRate: 48000 })` → `{ frames, sampleRate,
  position, render(count) }`: interleaved stereo `Float32Array` chunks, so
  a long song never sits in memory at once; `renderSong(song)` for short
  ones. Chunked and whole renders give the same samples.
- `encodeWav(chunks, sampleRate)` — 16-bit PCM; `wavHeader` and `pcm16`
  for streaming.
- `songKey(song)` — 20 hex digits of the SHA-256 of the engine's version
  and the canonical song (names and the `key` / `scale` hints left out),
  as for web clips.

Speed depends on what is asked: drums alone render hundreds of times
faster than real time, but sixteen parts of sixteen seven-voice unison
notes each render slower than real time. Rendering therefore runs off the
server's main thread and can be cancelled.

**Deterministic:** no `Math.random`, no clocks; noise comes from a seeded
generator; the same song gives the same samples in every run, in Node and
in the browser. `tests/music/parity.test.js` proves the last part.

**Theory helpers** (`src/utils/music/theory/`) write notes; they are tools
for the editor and the director, not part of what a song stores:
`chord('Am7')`, `scaleNotes(key, scale)`, `progression(key, scale,
'i-VI-III-VII')`, `voiceLead`, and builders that turn a chord sequence
into parts — `bassLine`, `padNotes`, `arpeggio`, `melody` — all seeded;
`BEATS` and `drumPart(name)` — named drum patterns with a fill (four on
the floor, backbeat, boom-bap, half-time, breakbeat, trap, bossa).

**Unchanged.** `tests/music/unchanged.test.js` pins the samples of every
preset, every kit and five arrangements by fingerprint, with the key of
their rendering: a change that makes the engine play an existing song
differently fails there. When that is meant, `ENGINE_VERSION` is raised.

**MIDI.** `parseMidi(bytes)` reads a Standard MIDI File; `songFromMidi`
turns it into `{ song, warnings }` (channel 10 onto the kit by the General
MIDI drum map, programs onto the nearest preset; tempo changes,
controllers and pitch bend are ignored, and it says so); `songToMidi(song)`
writes one.

## Sound effects

`src/utils/music/sfx/`. One-shots a video uses — a whoosh on a transition,
a riser into a moment — are **tiny songs**: one bar, a few parts with a
patch written for the purpose, the ring-out as the song's tail. So an
effect is a music clip like any other: placed, trimmed, faded and opened in
the music editor with what exists, rendered by the server and played in
the page as the same samples, with nothing to install and no sample
shipped.

| Effect | Kind | Usual length | What it is | Settings |
| ------ | ---- | ------------ | ---------- | -------- |
| `whoosh` | move | 1.15 s | Two bands of noise, left then right, that sweep up four octaves and back while they swell and die | length 0.2–4 (0.8), pitch, brightness |
| `riser` | build | 2.6 s | Noise whose band climbs and a saw tone that climbs an octave to the key note, both growing, with a flutter that grows too; cut at its end | length 0.5–8 (2), pitch, brightness, key |
| `downer` | fall | 1.9 s | The opposite: noise that starts open and closes, a tone that drops two octaves | length 0.4–6 (1.5), pitch, brightness, key |
| `impact` | hit | 1.9 s | A sine that drops into a low key note, a thump an octave above, a crack of noise, in a large room | length 0.5–4 (1.4, the ring), pitch, brightness, key |
| `thud` | hit | 0.65 s | A low sine knock and a tap of dull noise, dry | pitch |
| `pop` | accent | 0.6 s | A sine that jumps up sixteen semitones in 50 ms and is gone | pitch |
| `tick` | accent | 0.5 s | 20 ms of narrow high noise and the click of a falling sine | pitch, brightness |
| `chime` | accent | 2.5 s | The bell preset on the key note, its fifth a breath later | length 0.5–5 (2, the ring), pitch, brightness, key |
| `shimmer` | accent | 2.5 s | Seven high bells running up the key's pentatonic scale, echoing | length 0.4–3 (0.9), pitch, brightness, key, scale |
| `swell` | build | 2.6 s | A chord of the key (key note, fifth, octave, third) fading in as its filter opens, under a rising hiss; cut at its end | length 0.5–8 (1.6), pitch, brightness, key, scale |
| `slide` | move | 0.9 s | One soft note that glides up a fifth into its pitch | length 0.15–1.5 (0.4), pitch, brightness, key |
| `sting` | phrase | 3.6 s | The key's chord struck on the electric piano, a pad that blooms under it, three bells that climb to the key note | length 0.8–3 (1.4), pitch, brightness, key, scale |

- **`SFX`** — the catalog: `id`, `label`, `kind`, `description`, `seconds`
  (the usual length), `moment`, and `settings` — a parameter spec per
  setting the effect honours, with its range and default, the shape the
  synth's own parameters have. `SFX_KINDS` names the kinds.
- **`sfxSong(id, settings)`** — the song, normalised; `null` for an unknown
  effect. Settings: `length` (seconds: how long the effect takes to do
  what it does), `pitch` (semitones, −24…24), `brightness` (0…1),
  `key` and `scale` (tuned effects play the key note; major or minor
  decides a chord's third). Anything unusable is the default; it never
  throws.
- **`sfxMoment(id, settings)`** — seconds into the song at which the effect
  is at its point: 0 for a hit or an accent, half its length for a whoosh,
  its length for a riser or a swell. Put the clip that long before the
  frame the effect is for.
- **`SFX_INTENT`** (`sfx`) — what a clip that is an effect carries as its
  `intent`, so it is not taken for the music of a timeline.

**Length and frames.** The song's one bar lasts as long as the effect's
body (`length`; half a second at least — the shortest bar there is), so a
whoosh of 0.6 s is a bar of 0.6 s at 200 BPM and its loudest moment is
0.3 s after its clip starts, whatever the frame rate. A clip is as long as
the song's whole frames; cut shorter it wants a short fade.

**Level.** Every effect is set to a level of its own, measured (FFmpeg's
EBU R 128 meter): the sustained ones to a loudest momentary loudness of
about −18 LUFS (sting −17), the impact to a peak of −3.5 dBFS, the small
hits to peaks of −8 to −10 dBFS. None reaches the limiter. How loud an
effect is in a piece is its clip's volume: the director gives a whoosh
0.63 and an accent 0.5, which in `examples/made-from-nothing` puts the
whooshes 7–10 dB under the score over their length and the accents
0–11 dB ([DIRECTOR-MOTION.md § Sound](./DIRECTOR-MOTION.md#sound)).

**Measured, not heard.** `sfx/sfx.test.js` renders every effect and
measures it: it sounds, peaks at least 3 dB under the limiter, starts from
silence and is over before its song is; it is at its point where `moment`
says; every pair differs clearly in length, in where it is loudest, in
brightness, in the way its brightness moves or in being noise or tone;
`length`, `pitch`, `brightness` and `key` do what they say (a chime in D
rings at D within 6 cents); chunked rendering gives the same samples; each
renders tens to hundreds of times faster than it plays (here: the sting
about 80 times, the tick about 700). `tests/music/parity.test.js`
writes and renders every effect in Node and in Chromium: the same song, the
same samples.

## In the document

```json
{ "sourceFile": "/project/.nearedit/music/9be1c4….wav", "sourceIn": 0, "sourceOut": 10,
  "music": { "song": { "bpm": 120, "bars": 4, "parts": [] }, "key": "9be1c4…" } }
```

Exactly the shape of a [web clip](./WEBCLIP.md#in-the-document): the song
is the source of truth, `key` names the rendering `sourceFile` points at,
a clip is stale when `key !== songKey(song)`, and until it is rendered it
is a placeholder with a length. A music clip sits on an audio track; its
source is the song (`0 … songSeconds`, the whole frames that fit). A clip
is never both a web clip and a music clip. Operations
(`src/utils/edl/musicClip.js`): `insertMusicClip`, `updateSong`,
`setMusicRendering`, `musicClips`, `staleMusicClips`.

Rendered, it is an ordinary audio clip: volume, fades, volume keyframes,
the mixer and the render treat it like any file.

## Server and command line

| Method | Route | Purpose |
| ------ | ----- | ------- |
| POST | `/music/render` | `{ projectId, song }` → `{ file, key, duration, cached }`: answers when `<project>/.nearedit/music/<key>.wav` exists — rendered in a worker thread, at most `MUSIC_RENDER_CONCURRENCY` (2) at a time, once however many ask for the same song. A song the engine cannot finish in ten minutes is refused (422) |
| POST | `/music/import` | `{ projectId?, path }` — a `.mid` / `.midi` of at most 5 MB inside the allowed media folders — → `{ song, warnings }` |

**A render never misses its music.** When a render job starts, every music
clip the timeline plays whose rendering is missing or out of date is
rendered first and used; nobody has to press anything. The song decides,
not the `sourceFile` or `key` a posted document happens to carry.

```bash
nearedit music song.json -o song.wav
```

`nearedit render` and `frame` render a document's missing music clips
first, into `.nearedit/music/` beside the document; renderings are looked
for by key there and in every `--media` folder. `validate` reports a
song's problems with their place.

## In the editor

**Adding.** Create tab → **Music**: an empty song, every named beat, six
small loops (drums, bass, chords and a line on top, written by the theory
helpers from a row of a table) and the **sound effects**, each a tile with
a picture and a play button. Pressing a tile adds the clip at the edit
cursor on an audio track and selects it. An effect's tile shows its shape
— its level over time, from the engine's own rendering — and its length;
its play button plays it once; its clip is named by what it is (`Whoosh`)
and marked `intent: sfx`. "Import MIDI…" reads a `.mid` in the browser
(`songFromMidi`) and shows what it could not carry over.

**The music editor** opens on a double click, from the clip's context menu,
from the inspector, or with `Alt+M` (`music.edit`, both keymaps). It is a
dialog; under 760 px it fills the screen and its parts are tabs (Parts /
Grid / Sound).

- **Top bar**: play and stop (Space), the bars that repeat, tempo, swing,
  bars, beats to a bar, key and scale, and the mix bus.
- **Parts**: name, volume, mute, solo; for the open part pan, the two
  sends, the length of its loop and a strip of the song's bars, painted to
  say where it plays. Making a loop longer repeats what it plays. Solo is
  for listening while editing only — a song has none — and the list says so.
- **Drum grid**: a row per drum that plays (the rest under "more"), a
  button per step. A press cycles rest → hit → accent → soft, a drag
  paints; the toolbar chooses kit and grid, replaces the pattern with a
  beat, writes its fill into the last bar, and clears, shifts or fills the
  lane touched last. Arrows walk the grid, Enter cycles a step.
- **Piano roll**: click adds a note, drag moves, the end resizes, a drag on
  empty space selects, Delete removes; arrows nudge by grid step and
  semitone (Shift: an octave, or the length); with nothing selected they
  move a cursor and Enter adds. Rows outside the song's scale are shaded;
  pitches can snap to it. "Write…" replaces the part's notes with a bass
  line, chords, an arpeggio or a melody over a progression — chosen in the
  song's key or typed — one chord to a bar, seeded.
- **Sound**: the preset, then a control for every entry of `SYNTH_PARAMS`,
  grouped by its `group`, with "Reset to preset"; for drums, the kit.

**Hearing it.** The engine plays in the page: the song is rendered a few
milliseconds at a time on the main thread (`renderSliced`; a module worker
does not get the page's import map) into one buffer and looped with Web
Audio. Passes of the loop follow each other on the audio clock; when the
loop is the whole song the pass before rings out under the next. After an
edit the song is rendered again and the new buffer takes over at the next
bar line with a 12 ms cross-fade. A pressed step or key is heard at once,
as a one-hit song. Sound starts from a press or a key; a context the
browser keeps suspended is said, not hidden. The buffer holds the samples
of the server's file for the same song — checked in the page against the
WAV, byte for byte at 16 bits.

**Edits and rendering.** Every change is `updateSong` through the edit
session: one undo step per press, drag or typed value, and Ctrl+Z works in
the dialog. A little after a song was last changed the server is asked for
its rendering (one request per song; a request nobody waits for any more is
cancelled) and the answer is attached with `setMusicRendering` **outside
history**: `commit(next, { record: false })` of the edit session adds no
undo step and keeps redo (listeners see the reason `amend`). Until then the
clip plays its last rendering and is marked "rendering…"; a failure shows
on the clip, in the inspector and in the dialog with the server's
sentence, and is tried again when asked or when the song changes. Clips
that are out of date when a project opens are rendered then. Export needs
nothing: the server renders missing music itself.

**Inspector** group "Music": tempo, key, bars, the parts with a mute
button each, the status, "Edit…" and "Export MIDI" (`songToMidi`).

**Timeline.** A music clip has its own colour (`--color-clip-music`), the
label of its song (`songLabel`, until somebody names it), ticks at its bars
(and beats, zoomed in) and a picture of the song — notes as lines by
pitch, drum hits as dots — with the waveform of the rendering below it
where the lane is tall enough, and hatching before the first rendering.
Its bars and beats are snap targets, like the beats of analysed music.

Code: `src/utils/music/sfx/` (the effects), `src/utils/musicUi/`
(controllers), `music-*` components,
`src/utils/timeline/` (`clipMarksMusic.js`, `draw/musicClip.js`,
`musicSnap.js`, `menuMusic.js`).

## Limits

- One synth design and synthesised drums: it does basses, pads, plucks,
  leads and electronic kits well, and does not pretend to be a piano or an
  orchestra. Sample playback (SoundFonts) is not built.
- No audio effects on tracks or on other clips; reverb and delay exist
  inside a song only.
- No tempo changes inside a song, and no time signatures that change.
- The sounds — presets, kits and effects — were tuned by measurement
  (loudness, spectra, envelopes) and by looking at spectrograms, never by
  ear.
- An effect's level is fixed in its song; how loud it should be under a
  given piece is the clip's volume, and a matter of taste nobody here
  could judge.
