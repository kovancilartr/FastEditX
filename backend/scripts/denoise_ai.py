#!/usr/bin/env python3
"""
FastEditX — AI Stüdyo Ses Temizleyici (DeepFilterNet3 / Spectral AI Fallback)
Ham videodan veya kesilmiş videodan sesi 48kHz WAV olarak çıkarır,
DeepFilterNet3 (veya yüklü değilse noisereduce spectral AI) ile gürültüyü
stüdyo kalitesinde temizler ve temiz WAV çıktısı üretir.
"""
import json
import os
import subprocess
import sys
import tempfile


def extract_wav(input_media: str, wav_path: str, sr: int = 48000):
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-nostdin",
            "-i", input_media,
            "-vn",
            "-ac", "1",
            "-ar", str(sr),
            "-c:a", "pcm_s16le",
            "-loglevel", "error",
            wav_path,
        ],
        check=True,
    )


def enhance_with_deepfilternet(in_wav: str, out_wav: str) -> str:
    from df.enhance import enhance, init_df, load_audio, save_audio

    model, df_state, _ = init_df()
    audio, _ = load_audio(in_wav, sr=df_state.sr())
    enhanced = enhance(model, df_state, audio)
    save_audio(out_wav, enhanced, df_state.sr())
    return "DeepFilterNet3"


def enhance_with_noisereduce(in_wav: str, out_wav: str) -> str:
    import wave
    import numpy as np
    import noisereduce as nr

    with wave.open(in_wav, "rb") as wf:
        sr = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)

    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    reduced = nr.reduce_noise(
        y=samples,
        sr=sr,
        stationary=False,
        prop_decrease=0.82,
        n_fft=2048,
    )
    reduced = np.clip(reduced, -1.0, 1.0)
    out_i16 = (reduced * 32767.0).astype(np.int16)

    with wave.open(out_wav, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(out_i16.tobytes())
    return "SpectralAI-NoiseReduce"


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "input_media ve output_wav gerekli"}))
        sys.exit(1)

    input_media = sys.argv[1]
    output_wav = sys.argv[2]

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        raw_wav = tmp.name

    try:
        extract_wav(input_media, raw_wav, sr=48000)
        engine = ""
        try:
            engine = enhance_with_deepfilternet(raw_wav, output_wav)
        except Exception as df_err:
            sys.stderr.write(f"[FastEditX] DeepFilterNet fallback: {df_err}\n")
            engine = enhance_with_noisereduce(raw_wav, output_wav)

        print(json.dumps({"ok": True, "engine": engine, "output": output_wav}))
    finally:
        if os.path.exists(raw_wav):
            os.remove(raw_wav)


if __name__ == "__main__":
    main()
