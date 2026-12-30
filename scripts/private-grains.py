"""Convert approved, local exhaust excerpts to order-tracked PCM in memory."""
import base64
import hashlib
import io
import json
import os
import sys
import zipfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.ndimage import median_filter
from scipy.signal import find_peaks, resample

RATE = 48000
CARRIER = 200


def grain(samples, rate, center, tone, slope, cycles):
    # Estimate the local phase trajectory from nearby peaks. Tracking the
    # order instead of the loudest bin avoids jumping between harmonics.
    if not (20 <= tone <= 1000 and isinstance(cycles, int) and 2 <= cycles <= 512):
        raise ValueError("Invalid window")
    span = cycles / tone * .64
    times = np.arange(len(samples)) / rate - center
    mask = np.abs(times) < span + .08
    times, samples = times[mask], samples[mask]
    peaks = []
    for offset in np.linspace(-span, span, 11):
        predicted = tone + slope * offset
        section = samples[np.abs(times - offset) < .065]
        spec = abs(np.fft.rfft(section * np.hanning(len(section)), rate))
        bins = find_peaks(spec)[0]
        near = bins[abs(bins - predicted) < 10]
        if len(near):
            peaks.append((offset, near[np.argmax(spec[near])]))
    if len(peaks) < 6:
        raise ValueError("Firing tone not found")
    gradient, hz = np.polyfit(*zip(*peaks), 1)
    phase = times * (hz + gradient * times / 2)
    if not (20 <= hz <= 1000 and np.all(np.diff(phase) > 0)):
        raise ValueError("Unstable tone")
    n = cycles * (RATE // CARRIER)
    overlap = n // 4
    target = (np.arange(n + overlap) - (n + overlap) / 2) * CARRIER / RATE
    if target[0] < phase[0] or target[-1] > phase[-1]:
        raise ValueError("Short source window")
    wave = np.interp(target, phase, samples)
    blend = .5 - .5 * np.cos(np.linspace(0, np.pi, overlap))
    wave[:overlap] = wave[:overlap] * blend + wave[n:] * (1 - blend)

    return encode(wave[:n], hz, cycles)


def encode(wave, hz, cycles):
    # Reduce the local spectral floor and off-order rattles. Preserve lower
    # half orders and sidebands, and taper high-frequency dyno/wind noise.
    spectrum = np.fft.rfft(wave)
    order = np.arange(len(spectrum)) / cycles
    freq = order * hz
    floor = median_filter(abs(spectrum), size=31, mode="nearest")
    clean = np.maximum(.15, 1 - .95 * (floor / (abs(spectrum) + 1e-9)) ** 2)
    distance = abs(order * 2 - np.round(order * 2)) / 2
    clean *= .34 + .66 * np.exp(-((distance / .08) ** 2))
    clean *= (order >= .4) / np.sqrt(1 + (freq / 2400) ** 8)
    # Compensate for the mic's bass-heavy balance. Lift existing upper
    # exhaust partials, without restoring the broadband high-frequency bed.
    spectrum *= clean * np.clip(order ** .92, 1, 5.5)
    # Some rotary excerpts have a strong, broad half-order ridge. Keep
    # its rumble below the firing note as RPM crosses the middle bands.
    if 115 < hz < 240:
        spectrum[order < .8] *= .48
    # Keep the firing frequency audible through the crossfades even when
    # the mic picked up a louder subharmonic or turbo whistle.
    fundamental = abs(spectrum[cycles])
    if not np.isfinite(fundamental) or fundamental < 1e-8:
        raise ValueError("Missing firing tone")
    spectrum *= np.minimum(1, .85 * fundamental / (abs(spectrum) + 1e-9))
    spectrum[cycles] *= 1 / .85
    spectrum *= np.exp(-1j * order * np.angle(spectrum[cycles]))
    pcm = np.fft.irfft(spectrum)
    # Soft compression keeps repeated pressure pulses from pumping in level.
    pcm = np.tanh(.68 * pcm / np.std(pcm))
    pcm -= np.mean(pcm)
    # Compression can move the loudest partial up an octave. Retain its
    # timbre while keeping the tracked order dominant across adjacent loops.
    partials = np.fft.rfft(pcm)
    partials[cycles] = max(abs(partials[cycles]), 1.45 * np.max(abs(np.delete(partials, cycles))))
    pcm = np.fft.irfft(partials)
    pcm *= min(.19 / np.std(pcm), .8 / np.max(abs(pcm)))
    return {"hz": round(float(hz), 3), "pcm": base64.b64encode((pcm * 32767).astype("<i2")).decode()}


def verified(config):
    path = (Path.home() / config["archive"]).resolve()
    if path.is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Keep recordings outside the checkout")
    payload = path.read_bytes()
    if hashlib.sha256(payload).hexdigest() != config["sha256"]:
        raise ValueError("Archive checksum mismatch")
    return zipfile.ZipFile(io.BytesIO(payload))


def read(archive, filename):
    entry = archive.getinfo(filename)
    if entry.file_size > 16000000 or not entry.filename.endswith(".wav"):
        raise ValueError("Unexpected audio member")
    rate, samples = wavfile.read(io.BytesIO(archive.read(entry)))
    samples = samples.astype(float)
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    if not np.max(abs(samples)):
        raise ValueError("Silent audio member")
    return samples / np.max(abs(samples)), rate


def prepare(config):
    bands = []
    windows = config.get("windows", [])
    if "grains" in config:
        # These hand-screened loops have integer acoustic periods. Normalize
        # them to the same phase grid, skipping alternate and A/B excerpts.
        with verified(config["grains"]) as archive:
            for name, hz in config["grains"]["tones"].items():
                samples, rate = read(archive, name)
                cycles = round(hz * len(samples) / rate)
                if not (20 <= hz <= 1000 and 2 <= cycles <= 512):
                    raise ValueError("Invalid loop")
                wave = resample(samples, cycles * (RATE // CARRIER))
                bands.append(encode(wave, cycles * rate / len(samples), cycles))
    if windows:
        with verified(config) as archive:
            clips = {name: read(archive, config["clips"][name]) for name in {w[0] for w in windows}}
        bands.extend(grain(*clips[name], *window) for name, *window in windows)
    if not bands or len({b["hz"] for b in bands}) != len(bands):
        raise ValueError("Expected distinct frequency anchors")
    return sorted(bands, key=lambda b: b["hz"])


if __name__ == "__main__":
    path = Path(os.environ.get("NOHESI_BANKS", Path.home() / ".no-hesi" / "banks.json")).resolve()
    if path.is_relative_to(Path(__file__).resolve().parents[1]):
        sys.exit("Keep the bank configuration outside the checkout")
    banks = {}
    inputs = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {}
    for key, config in inputs.items():
        if key not in ("competition", "rx8", "supra", "911"):
            continue
        try:
            banks[key] = prepare(config)
        except (OSError, KeyError, TypeError, ValueError, IndexError, zipfile.BadZipFile):
            print("Skipping unavailable or invalid bank", key, file=sys.stderr)
    json.dump(banks, sys.stdout, allow_nan=False)
