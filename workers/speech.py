#!/usr/bin/env python3
"""Speech: read a text, write it spoken as a sound file, and say when every word is.

Used by NearEdit's narration from text (docs/app-spec/SPEECH.md): the
built-in `kokoro` engine. The server starts this script once for each
paragraph, and it can be run by hand.

    python3 speech.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin
        --voice af_heart --out said.wav [--text script.txt] [--speed 1.0]
        [--threads 0] [--device auto]
    python3 speech.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin --check

stdin:  the text, UTF-8 (or --text, a file that holds it)
stdout: one JSON object a line. While it works {"progress": 0..1, "message"};
        at the end {"done": true, "duration", "sample_rate", "language",
        "words": [{"word", "start", "end"}], "load", "synth", "phonemes"} -
        the words as they were typed, each with the seconds it is heard at
stderr: what went wrong, one line

Exit status: 0 done, 2 bad arguments, 3 kokoro-onnx (or onnxruntime, numpy)
is missing, 4 no model or no voices file, 5 the model does not load or run,
6 no such voice, 7 the text has nothing that can be said.

--check loads everything, says one word and prints one JSON line:
{"python", "kokoro_onnx", "onnxruntime", "numpy", "model", "timings",
 "sample_rate", "voices": [...]}.

How it works: the Kokoro model (82 million parameters, Apache 2.0) is run
by the kokoro-onnx library on the processor. The text is turned into
phonemes by espeak-ng, the model says them - a long text in passages that
end with a sentence - and reports how long each phoneme lasts. Which
phonemes belong to which typed word is found by writing every word's
phonemes alone and lining them up with those of the whole passage. What the
model puts under 20 Hz - it speaks a little above zero - is taken out, and
the whole is brought to one loudness (about -23 LUFS), whatever the voice.

Requires: pip install kokoro-onnx     (brings onnxruntime, numpy, phonemizer, espeak-ng)
"""

import argparse
import difflib
import json
import re
import sys
import time
import wave

EXIT_DEPENDENCY = 3
EXIT_NO_MODEL = 4
EXIT_BAD_MODEL = 5
EXIT_NO_VOICE = 6
EXIT_NOTHING = 7

# The first letter of a voice says what language it speaks; these are the
# ones espeak-ng writes phonemes for that the model was trained on. Japanese
# (j) and Mandarin (z) voices need another phonemizer and are left out.
LANGUAGES = {"a": "en-us", "b": "en-gb", "e": "es", "f": "fr-fr", "h": "hi", "i": "it", "p": "pt-br"}
PASSAGE = 400          # characters said in one pass: beyond this the model starts to rush
PAUSE = 0.3            # seconds between two passages (each ends with a sentence)
QUIET = 0.01           # a word ends where its sound falls under this much of the loudest
LEVEL = 0.079          # how loud narration is made: its sound 22 dB under full scale (-23 LUFS)
CEILING = 0.89         # ...unless its highest peak would then pass 1 dB under full scale
MARKS = set(";:,.!?—…\"()“”")
SENTENCE_END = re.compile("[.!?…][\"'”’)\\]]*$")
TITLE = re.compile(r"^\W*(dr|mr|mrs|ms|prof|st|mt|sr|jr|vs|no|gen|col|lt|sgt|rev|\w)\.$", re.I)


def fail(code, message):
    """Say what is wrong on stderr and stop with an exit status that tells it apart."""
    sys.stderr.write("speech: %s\n" % message)
    sys.stderr.flush()
    sys.exit(code)


def say(line):
    """One JSON object on stdout, at once."""
    sys.stdout.write(json.dumps(line) + "\n")
    sys.stdout.flush()


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--model", required=True, help="the Kokoro ONNX model")
    parser.add_argument("--voices", required=True, help="the voices file that goes with it")
    parser.add_argument("--voice", default="af_heart", help="a voice of the voices file")
    parser.add_argument("--speed", type=float, default=1.0, help="0.5 to 2 (default 1)")
    parser.add_argument("--out", default="", help="the WAV file to write")
    parser.add_argument("--text", default="", help="a UTF-8 file with the text; default: stdin")
    parser.add_argument("--threads", type=int, default=0, help="CPU threads; 0 = all cores")
    parser.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda"])
    parser.add_argument("--check", action="store_true",
                        help="load everything, say one word, print one JSON line and stop")
    args = parser.parse_args(argv)
    if not args.check and not args.out:
        parser.error("--out is required")
    if not 0.5 <= args.speed <= 2 or args.threads < 0:
        parser.error("--speed is 0.5 to 2, --threads 0 or more")
    return args


def load_libraries():
    """numpy, onnxruntime and kokoro_onnx, or exit 3 naming the one that is missing."""
    found = []
    for name in ("numpy", "onnxruntime", "kokoro_onnx"):
        try:
            found.append(__import__(name))
        except ImportError as error:
            fail(EXIT_DEPENDENCY, "missing module %s (%s): pip install kokoro-onnx" % (name, error))
    return found


def open_voice(ort, kokoro_onnx, args):
    """The model with its voices, or exit 4 (a file is missing) / 5 (it does not load)."""
    for what, path in (("model", args.model), ("voices file", args.voices)):
        try:
            with open(path, "rb") as handle:
                handle.read(1)
        except OSError as error:
            fail(EXIT_NO_MODEL, "no %s at %s (%s)" % (what, path, error.strerror or error))
    options = ort.SessionOptions()
    options.log_severity_level = 3
    if args.threads:
        options.intra_op_num_threads = args.threads
    have = ort.get_available_providers()
    if args.device == "cuda" and "CUDAExecutionProvider" not in have:
        fail(2, "--device cuda, but this onnxruntime has no CUDA: pip install onnxruntime-gpu")
    wanted = [] if args.device == "cpu" else ["CUDAExecutionProvider"]
    providers = [name for name in wanted if name in have] + ["CPUExecutionProvider"]
    try:
        session = ort.InferenceSession(args.model, options, providers=providers)
        return kokoro_onnx.Kokoro.from_session(session, args.voices)
    except Exception as error:  # onnxruntime, numpy and espeak each raise their own
        fail(EXIT_BAD_MODEL, "the model at %s does not load with the voices at %s: %s"
             % (args.model, args.voices, str(error).split("\n")[0]))


def speakable(kokoro):
    """The voices of the file this worker can speak, in the file's order of names."""
    return [name for name in kokoro.get_voices() if name[:1] in LANGUAGES and name[1:2] in "fm"]


def passages(text):
    """The text in pieces said in one pass each: whole sentences, `PASSAGE` characters at most
    where the sentences allow it. A paragraph of ordinary length is one piece."""
    sentences, current = [], []
    for word in text.split():
        current.append(word)
        if SENTENCE_END.search(word) and not TITLE.match(word):
            sentences.append(" ".join(current))
            current = []
    if current:
        sentences.append(" ".join(current))
    pieces = []
    for sentence in sentences:
        if pieces and len(pieces[-1]) + 1 + len(sentence) <= PASSAGE:
            pieces[-1] += " " + sentence
        else:
            pieces.append(sentence)
    return pieces


def said_alone(kokoro, words, language):
    """The phonemes of each word written alone, as the model's alphabet has them (no sound)."""
    import phonemizer

    def alone(texts):
        return phonemizer.phonemize(texts, language, preserve_punctuation=True, with_stress=True)

    phonemes = alone(words)
    if len(phonemes) != len(words):  # a word it has nothing for was dropped: ask one by one
        phonemes = [alone(word) for word in words]
    return [kokoro.tokenizer.known(" ".join(str(one).split())) for one in phonemes]


def owners(alone, said):
    """For every phoneme of a passage the index of the typed word it belongs to; -1 for a gap.

    `alone` are the words' own phonemes, `said` the passage's. In a sentence
    words lose stresses, run together ("of the") or change a vowel, so the
    two are lined up as wholes; what did not line up takes the word of the
    sounds it is joined to, and a run of sounds nothing is known of goes to
    the word between its neighbours'.
    """
    expected, whose = [], []
    for index, phonemes in enumerate(alone):
        expected.append(" ")
        whose.append(-1)
        expected.extend(phonemes)
        whose.extend(index if char != " " else -1 for char in phonemes)
    belongs = [-1] * len(said)
    matcher = difflib.SequenceMatcher(None, "".join(expected), said, autojunk=False)
    for at, to, size in matcher.get_matching_blocks():
        for offset in range(size):
            if said[to + offset] != " ":
                belongs[to + offset] = whose[at + offset]
    for index in range(1, len(said)):  # forwards: what follows a known sound in its run
        if said[index] != " " and belongs[index] < 0 and said[index - 1] != " ":
            belongs[index] = belongs[index - 1]
    for index in range(len(said) - 2, -1, -1):  # backwards: what leads up to one
        if said[index] != " " and belongs[index] < 0 and said[index + 1] != " ":
            belongs[index] = belongs[index + 1]
    floor, last = -1, len(alone) - 1  # `floor`: the word the sounds before belong to
    for run in re.finditer(r"[^ ]+", said):
        first, past = run.span()
        if belongs[first] < 0:
            ahead = next((word for word in belongs[past:] if word >= 0), last)
            belongs[first:past] = [min(floor + 1, ahead, last)] * (past - first)
        for index in range(first, past):  # never back to an earlier word
            floor = belongs[index] = max(belongs[index], floor)
    return belongs


def place_words(np, words, alone, spoken, audio, rate):
    """When each typed word is heard: (start, end) in seconds of the passage.

    A word begins with its first phoneme and ends with its last; a mark is
    no sound, unless the word is nothing else. The model counts the breath
    before a comma or a full stop to the sound before it, so an end is
    brought back to where the word's sound stops. A word that got no sound
    sits at the end of the one before it.
    """
    said = "".join(timing.phoneme for timing in spoken)
    belongs = owners(alone, said)
    sounds, marks = [None] * len(words), [None] * len(words)
    for timing, word in zip(spoken, belongs):
        if word < 0:
            continue
        spans = marks if timing.phoneme in MARKS else sounds
        start, end = spans[word] or (timing.start, timing.end)
        spans[word] = (min(start, timing.start), max(end, timing.end))
    loud, floor, frame = loudness(np, audio, rate)
    placed, clock = [], 0.0
    for sound, mark in zip(sounds, marks):
        start, end = sound or mark or (clock, clock)
        start = max(start, clock)
        end = max(end, start)
        if sound:
            first = int(start * rate) // frame
            heard = np.nonzero(loud[first:int(end * rate) // frame + 1] > floor)[0]
            if len(heard):
                end = max(start + 0.05, min(end, (first + int(heard[-1]) + 3) * frame / float(rate)))
        placed.append((start, end))
        clock = end
    return placed


def settled(np, audio, rate):
    """The sound without what lies under hearing. While it speaks, the model's sound sits a
    little above zero: about a third of its power is under 20 Hz, where nothing is heard and
    room for the peaks is spent. Nothing under 20 Hz is kept, all of it above 40 Hz."""
    if len(audio) < rate // 10:
        return audio
    tones = np.fft.rfftfreq(len(audio), 1.0 / rate)
    keep = 0.5 - 0.5 * np.cos(np.pi * np.clip((tones - 20.0) / 20.0, 0.0, 1.0))
    return np.fft.irfft(np.fft.rfft(audio) * keep, len(audio)).astype(audio.dtype)


def loudness(np, audio, rate):
    """Per hundredth of a second how loud the sound is, and the floor under which it is quiet."""
    frame = max(1, rate // 100)
    usable = len(audio) // frame * frame
    loud = np.sqrt((audio[:usable].reshape(-1, frame) ** 2).mean(1)) if usable else np.zeros(1)
    return loud, float(loud.max()) * QUIET, frame


def levelled(np, audio, rate):
    """The narration at one loudness, whatever the voice: the voices of the model differ by
    5 dB among themselves. One gain for the whole of it, measured where there is sound."""
    loud, floor, _ = loudness(np, audio, rate)
    sound = loud[loud > floor]
    peak = float(np.abs(audio).max()) if len(audio) else 0.0
    if not len(sound) or peak <= 0:
        return audio
    return audio * min(LEVEL / float(np.sqrt((sound ** 2).mean())), CEILING / peak)


def write_wav(np, path, audio, rate):
    """16-bit mono PCM."""
    pcm = np.rint(np.clip(audio, -1.0, 1.0) * 32767.0).astype("<i2")
    with wave.open(path, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes(pcm.tobytes())


def run_check(np, ort, kokoro_onnx, kokoro, args):
    """Say one word and tell what was used, as one JSON line."""
    voices = speakable(kokoro)
    if not voices:
        fail(EXIT_BAD_MODEL, "the voices file at %s has no voice this worker can speak" % args.voices)
    try:
        audio, rate, spoken = kokoro.create_timed("Ready.", voices[0], 1.0, LANGUAGES[voices[0][0]])
    except Exception as error:
        fail(EXIT_BAD_MODEL, "the model at %s does not run: %s" % (args.model, str(error).split("\n")[0]))
    if len(audio) < rate // 10:
        fail(EXIT_BAD_MODEL, "the model at %s gave no sound" % args.model)
    version = getattr(kokoro_onnx, "__version__", "")
    if not version:
        import importlib.metadata
        version = importlib.metadata.version("kokoro-onnx")
    say({"python": sys.version.split()[0], "kokoro_onnx": version, "onnxruntime": ort.__version__,
         "numpy": np.__version__, "model": args.model, "timings": bool(spoken),
         "sample_rate": int(rate), "voices": voices})


def main(argv=None):
    args = parse_args(argv)
    started = time.time()
    np, ort, kokoro_onnx = load_libraries()
    kokoro = open_voice(ort, kokoro_onnx, args)
    if args.check:
        return run_check(np, ort, kokoro_onnx, kokoro, args)
    if args.voice not in speakable(kokoro):
        fail(EXIT_NO_VOICE, "no voice called %s in %s" % (args.voice, args.voices))
    language = LANGUAGES[args.voice[0]]
    try:
        raw = open(args.text, "rb").read() if args.text else sys.stdin.buffer.read()
    except OSError as error:
        fail(2, "cannot read %s (%s)" % (args.text, error.strerror or error))
    text = " ".join(raw.decode("utf-8", "replace").split())
    pieces = passages(text)
    if not pieces:
        fail(EXIT_NOTHING, "the text has nothing that can be said")
    loaded = time.time()
    say({"progress": 0.05, "message": "Speaking as %s" % args.voice})
    sounds, words, clock, phonemes, rate = [], [], 0.0, 0, 24000
    for index, piece in enumerate(pieces):
        try:
            audio, rate, spoken = kokoro.create_timed(piece, args.voice, args.speed, language)
        except ValueError as error:  # nothing in it the model has a sound for
            if len(pieces) == 1:
                fail(EXIT_NOTHING, "the text has nothing that can be said (%s)" % error)
            continue
        except Exception as error:
            fail(EXIT_BAD_MODEL, "the model failed: %s" % str(error).split("\n")[0])
        audio = settled(np, audio, rate)
        typed = piece.split()
        if spoken:
            placed = place_words(np, typed, said_alone(kokoro, typed, language), spoken, audio, rate)
        else:  # a model that reports no durations: the caller works the times out
            placed = []
        if sounds:
            gap = np.zeros(int(PAUSE * rate), dtype=audio.dtype)
            sounds.append(gap)
            clock += len(gap) / rate
        for word, (start, end) in zip(typed, placed):
            words.append({"word": word, "start": round(clock + start, 3), "end": round(clock + end, 3)})
        sounds.append(audio)
        clock += len(audio) / rate
        phonemes += len(spoken)
        done = sum(len(part) for part in pieces[:index + 1]) / float(sum(len(part) for part in pieces))
        say({"progress": round(0.05 + 0.9 * done, 3), "message": "Spoke %d of %d passages" % (index + 1, len(pieces))})
    if not sounds:
        fail(EXIT_NOTHING, "the text has nothing that can be said")
    whole = levelled(np, np.concatenate(sounds), rate)
    try:
        write_wav(np, args.out, whole, int(rate))
    except OSError as error:
        fail(2, "cannot write %s (%s)" % (args.out, error.strerror or error))
    say({"done": True, "duration": round(len(whole) / float(rate), 4), "sample_rate": int(rate),
         "language": language.split("-")[0], "words": words, "phonemes": phonemes,
         "load": round(loaded - started, 3), "synth": round(time.time() - loaded, 3)})


if __name__ == "__main__":
    main()
