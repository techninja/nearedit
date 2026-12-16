# Brief 6 — Record in the Editor: Voice, Camera, Screen

**Agreed with the owner; not built.**

## Why

Today every piece of media must already be a file in the project folder.
A voiceover spoken to the picture, a quick take to camera, a screen
capture — each is a trip to another program. Browsers can record all
three; nothing in NearEdit asks them to (no `MediaRecorder`,
`getUserMedia` or `getDisplayMedia` anywhere in `src/`).

## What to build

1. **Voiceover to the picture**: arm a track, press record — a short
   count-in, the timeline plays (its own sound through headphones, or
   muted, the person's choice — a microphone hears loudspeakers), the
   microphone is recorded; stop puts the take at the place it was spoken,
   on the armed track. A second take over the same place is kept as
   another take, not an overwrite (the generated clips' *takes* are the
   model — `docs/app-spec/GENERATE.md`).
2. **Camera** and **screen** (a tab, a window or the whole screen, with
   or without its sound and the microphone): the same flow, the result on
   a picture track at the cursor.
3. **Getting it into the project**: recorded data is sent to the server
   in pieces while recording (a long take must not live in the page's
   memory), written into the project folder, then **made regular** —
   what a browser records has a variable frame rate and often no length
   in its header. One FFmpeg pass gives it a constant frame rate, a
   length and sound that stays in step; the raw recording is kept until
   that has succeeded.
4. **Afterwards, by itself**: the ordinary analysis (waveform,
   transcript when a transcriber is configured), so the take is
   searchable and captionable at once.
5. **Latency**: what was said lands late by the input delay. Measure it
   once per device with a click played and recorded (a calibration
   step), store it per device, and shift takes by it.

## Things to decide with numbers

- The container and codecs the browser offers differ (Chromium: WebM
  with VP8/VP9/H.264 and Opus; Safari: MP4). Ask `isTypeSupported`,
  prefer what needs least work after.
- Recording needs a **secure context**: `localhost` is one; another
  machine on the network reaching NearEdit over plain `http` is not, and
  the browser will refuse the microphone. Detect it and say what to do
  (the documentation needs a short section on serving over HTTPS or
  tunnelling).
- A media upload route does not exist yet (only brand kits accept
  files — `src/api/kits/upload.js` shows the checks to copy: size
  limits, type by content, names made safe, nothing outside the folder).

## A cut

| Agent | Owns |
| ----- | ---- |
| `record-server` | `src/api/record/**` (receiving pieces, the regularising job, cleanup of abandoned takes), tests with recorded-looking files made by FFmpeg (variable frame rate, no duration) |
| `record-ui` | `src/utils/recordUi/**`, `record-*` components: arming, the count-in, levels while recording, device choice, the calibration, takes |

Write `docs/app-spec/RECORD.md` first. Speed and tracking do not depend
on this; it can run beside them.

## Acceptance

- In Chromium with its fake devices (`--use-fake-device-for-media-stream`,
  `--use-fake-ui-for-media-stream`, and a file as the fake microphone): a
  voiceover take recorded against a playing timeline lands within one
  frame of where the known test signal says it should, after calibration.
- A ten-minute recording: memory of the page stays flat (measure it);
  the server's file is complete if the page is closed mid-take.
- The regularised file: constant frame rate, correct length, sound in
  step at the start and at the end (a clap track at both ends).
- Refusals read well: no device, permission denied, not a secure context.
- Real microphones and cameras were not available where this was planned:
  say plainly what was only run with fake devices.
