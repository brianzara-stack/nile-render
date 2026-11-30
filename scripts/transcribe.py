#!/usr/bin/env python3
"""Word-level transcription with faster-whisper, for scripts/clip-finder.mjs.

    python3 scripts/transcribe.py <audio> --model base.en [--out words.json]

Writes {"language": ..., "seconds": ..., "words": [[text, start, end], ...]}
to --out (or stdout). Runs on CPU with int8 weights, which is what a GitHub
runner has. Greedy decoding and no conditioning on previous text: a little
less accurate than beam search, much faster, and it avoids Whisper's habit of
looping on a phrase for minutes in long files.
"""
import argparse
import json
import os
import sys
import time

from faster_whisper import WhisperModel


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "base.en"))
    ap.add_argument("--language", default=None)
    ap.add_argument("--beam", type=int, default=1)
    ap.add_argument("--out", default=None)
    args = ap.parse_args()

    t0 = time.time()
    model = WhisperModel(args.model, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
    segments, info = model.transcribe(
        args.audio,
        language=args.language or ("en" if args.model.endswith(".en") else None),
        beam_size=args.beam,
        word_timestamps=True,
        vad_filter=True,
        condition_on_previous_text=False,
    )
    words = []
    for seg in segments:
        for w in seg.words or []:
            text = w.word.strip()
            if text:
                words.append([text, round(w.start, 3), round(w.end, 3)])
    out = {
        "language": info.language,
        "seconds": round(info.duration, 2),
        "transcribe_seconds": round(time.time() - t0, 1),
        "model": args.model,
        "words": words,
    }
    if args.out:
        with open(args.out, "w") as f:
            json.dump(out, f)
    else:
        json.dump(out, sys.stdout)
    print(
        f"[transcribe] {args.model}: {out['seconds']:.0f}s audio in {out['transcribe_seconds']:.0f}s, {len(words)} words",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
