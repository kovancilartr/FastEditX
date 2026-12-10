#!/usr/bin/env python3
"""
FastEditX — %100 Telifsiz (Orijinal Sentez) YouTube/TikTok SFX Üretici
storage/assets/sfx/ klasörüne 6 adet temiz 48kHz WAV ses efekti üretir:
  whoosh.wav, pop.wav, ding.wav, click.wav, alert.wav, riser.wav
"""
import os
import sys
import wave
import numpy as np

SR = 48000


def save_wav(path: str, samples: np.ndarray):
    peak = np.max(np.abs(samples)) or 1.0
    norm = np.clip(samples / peak * 0.88, -1.0, 1.0)
    pcm = (norm * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def make_whoosh() -> np.ndarray:
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(len(t))
    # Smooth moving-average low-pass sweep
    env = np.sin(np.pi * (t / dur)) ** 1.8
    kernel = np.hanning(45)
    kernel /= kernel.sum()
    filtered = np.convolve(noise, kernel, mode="same")
    # Add subtle tonal air sweep (140Hz -> 420Hz -> 120Hz)
    freq = 140 + 280 * np.sin(np.pi * (t / dur))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = 0.25 * np.sin(phase)
    return (filtered * 0.85 + tone) * env


def make_pop() -> np.ndarray:
    dur = 0.14
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 220 * np.exp(12 * t)
    freq = np.minimum(freq, 950)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-28 * t) * (1 - np.exp(-220 * t))
    return np.sin(phase) * env


def make_ding() -> np.ndarray:
    dur = 0.65
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = (
        0.65 * np.sin(2 * np.pi * 1046.5 * t) * np.exp(-5.5 * t)
        + 0.28 * np.sin(2 * np.pi * 2093.0 * t) * np.exp(-9.0 * t)
        + 0.12 * np.sin(2 * np.pi * 3136.0 * t) * np.exp(-14.0 * t)
    )
    attack = np.minimum(1.0, t / 0.005)
    return sig * attack


def make_click() -> np.ndarray:
    dur = 0.06
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = np.sin(2 * np.pi * 1800 * t) + 0.5 * np.sin(2 * np.pi * 3400 * t)
    env = np.exp(-90 * t)
    return sig * env


def make_alert() -> np.ndarray:
    dur = 0.36
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Two crisp upward notes (E5 -> A5)
    s1 = np.where(t < 0.15, np.sin(2 * np.pi * 659.25 * t) * np.exp(-12 * t), 0.0)
    t2 = np.maximum(0.0, t - 0.14)
    s2 = np.where(t >= 0.14, np.sin(2 * np.pi * 880.0 * t2) * np.exp(-10 * t2), 0.0)
    return s1 + s2


def make_riser() -> np.ndarray:
    dur = 0.75
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 180 + 720 * ((t / dur) ** 2)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    env = ((t / dur) ** 1.6) * np.minimum(1.0, (dur - t) / 0.04)
    rng = np.random.default_rng(7)
    air = np.convolve(rng.standard_normal(len(t)), np.hanning(31) / np.hanning(31).sum(), mode="same")
    return (0.65 * np.sin(phase) + 0.35 * air) * env


def main():
    out_dir = sys.argv[1] if len(sys.argv) > 1 else "./storage/assets/sfx"
    os.makedirs(out_dir, exist_ok=True)
    generators = {
        "whoosh.wav": make_whoosh,
        "pop.wav": make_pop,
        "ding.wav": make_ding,
        "click.wav": make_click,
        "alert.wav": make_alert,
        "riser.wav": make_riser,
    }
    for name, fn in generators.items():
        save_wav(os.path.join(out_dir, name), fn())
    print("SFX pack ready:", ", ".join(generators.keys()))


if __name__ == "__main__":
    main()
