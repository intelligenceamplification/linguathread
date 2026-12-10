#!/usr/bin/env python3
"""Offline signal triage, not pronunciation or listening approval. One path per input line."""
from array import array
from concurrent.futures import ThreadPoolExecutor
from math import sqrt
import os
import subprocess
import sys

DECODER = os.environ.get("FFMPEG_AUDIO_AUDIT", "ffmpeg")
RATE, WIDTH = 24000, 240

def scan(path):
    process = subprocess.run([DECODER, "-v", "error", "-i", path, "-vn", "-sn",
                              "-ac", "1", "-ar", str(RATE), "-f", "f32le", "pipe:1"],
                             capture_output=True, check=False, timeout=20)
    samples = array("f", process.stdout)
    if process.returncode or not samples:
        return "decode-error\t0\t0\t0\t0"
    rms = []
    for start in range(0, len(samples), WIDTH):
        piece = samples[start:start + WIDTH]
        rms.append(sqrt(sum(float(x) * x for x in piece) / len(piece)))
    active = [index for index, level in enumerate(rms) if level >= max(0.004, max(rms) * 0.10)]
    duration = len(samples) / RATE
    leading = (active[0] * WIDTH / RATE) if active else 0
    trailing = max(0, duration - (active[-1] + 1) * WIDTH / RATE) if active else 0
    # AAC can overshoot ±1 when decoded. Peaks and tight windows are only review cues.
    peaks = sum(abs(x) >= 0.999 for x in samples)
    flags = (["no-detectable-speech"] if not active else
             (["early-edge"] if leading < 0.015 else []) + (["late-edge"] if trailing < 0.025 else []))
    if peaks >= max(8, len(samples) // 500):
        flags.append("peak-review")
    return f"{','.join(flags)}\t{duration}\t{leading}\t{trailing}\t{peaks}"

if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=4) as pool:
        for result in pool.map(scan, (line.rstrip("\n") for line in sys.stdin)):
            print(result)
