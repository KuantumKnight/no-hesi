"""Analyze Chrome's 48 kHz master output alongside recorded simulation frames."""
import json
import sys
from pathlib import Path

import numpy as np

RATE = 48000


def segment(pcm, start, stop):
    return pcm[round(start * RATE):round(stop * RATE)]


def peak(pcm, t):
    part = segment(pcm, t - .045, t + .045)
    spec = abs(np.fft.rfft(part * np.hanning(len(part)), RATE))
    return np.argmax(spec[22:1600]) + 22


def high(pcm):
    blocks = segment(pcm, 2, 10).reshape(-1, 4800)
    spec = abs(np.fft.rfft(blocks * np.hanning(4800))) ** 2
    return 10 * np.log10(spec[:, 500:1400].sum() / spec.sum())


def check(path):
    name = path.stem
    pcm = np.fromfile(path, '<f4')
    rows = json.loads(path.with_suffix(".json").read_text())
    times, rpm, gear, throttle = np.array([r[:4] for r in rows]).T
    assert np.isfinite(pcm).all() and .05 < np.max(abs(pcm)) < 1
    assert np.max(abs(segment(pcm, 16.5, 16.95))) < .0001
    for start in [.5, 2, 8, 11, 13, 17.5]:
        assert np.std(segment(pcm, start, start + .2)) > .001
    shifts = np.diff(gear, prepend=gear[0])
    up = times[(shifts > 0) & (times < 9.9)]
    down = times[(shifts < 0) & (gear > 0)]
    assert len(up) >= 2 and len(down) > 0
    order = 2 if name == 'rx8' else 3
    tone = lambda t: round(np.interp(t - .025, times, rpm) * order / 60)
    events = [*up[:2], down[0]]
    stamps = [(t - .08, t + .18) for t in events]
    pairs = lambda fn: [(int(fn(a)), int(fn(b))) for a, b in stamps]
    observed = pairs(lambda t: peak(pcm, t))
    print(name, "peak", round(float(max(abs(pcm))), 3), "5-14 kHz dB", round(high(pcm), 1))
    print("  shifts", np.round(events, 3), "Hz", observed)
    assert all(before > after for before, after in observed[:2])
    if name != "wing":
        assert observed[2][0] < observed[2][1]
        assert np.max(np.abs(np.array(observed) - np.array(pairs(tone)))) <= 5
        held = [peak(pcm, t) for t in np.arange(18.5, 20.9, .12)]
        print("  held Hz", min(held), max(held), "expected", tone(19))
        assert abs(np.median(held) - tone(19)) < 5
        print("  predicted", pairs(tone))
        samples = np.arange(1.4, 15.6, .08)
        errors = [abs(peak(pcm, t) - tone(t)) / tone(t) for t in samples]
        print("  median error %", round(100 * np.median(errors), 2),
              "within 5%", round(100 * np.mean(np.array(errors) < .05), 1))
    if len(sys.argv) > 2:
        old = Path(sys.argv[3] if name == "wing" else sys.argv[2]) / path.name
        old_pcm = np.fromfile(old, '<f4')
        assert [r[:4] for r in rows if r[0] < 18] == [r[:4] for r in json.loads(old.with_suffix('.json').read_text()) if r[0] < 18]
        print("  baseline Hz", pairs(lambda t: peak(old_pcm, t)),
              "high band change dB", round(high(pcm) - high(old_pcm), 1))


for path in sorted(Path(sys.argv[1]).glob("*.f32")):
    check(path)
