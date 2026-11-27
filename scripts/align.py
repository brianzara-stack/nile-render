"""Where does a clip sit inside an episode? Cross-correlates two mono 8 kHz s16le files.

usage: python3 -I align.py episode.raw clip.raw  ->  {"offset": seconds, "score": 0..1}
"""
import json
import sys

import numpy as np

RATE = 8000


def load(path):
    x = np.fromfile(path, dtype=np.int16).astype(np.float32)
    return x - x.mean() if x.size else x


ep, clip = load(sys.argv[1]), load(sys.argv[2])
# Match on the first 20 s of the clip: plenty to be unique, and fast.
probe = clip[: RATE * 20]
if probe.size < RATE * 2 or ep.size < probe.size:
    print(json.dumps({"offset": None, "score": 0.0}))
    sys.exit(0)
n = 1 << int(np.ceil(np.log2(ep.size + probe.size)))
corr = np.fft.irfft(np.fft.rfft(ep, n) * np.conj(np.fft.rfft(probe, n)), n)[: ep.size - probe.size + 1]
best = int(np.argmax(corr))
# Normalised score: correlation at the peak against the energy of both windows.
win = ep[best : best + probe.size]
score = float(corr[best] / (np.linalg.norm(win) * np.linalg.norm(probe) + 1e-9))
print(json.dumps({"offset": best / RATE, "score": round(score, 3)}))
